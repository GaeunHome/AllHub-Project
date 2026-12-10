import { describe, expect, it } from "vitest";
import { checkTopik, readTopik, readTopikLock, splitForReview, topikForReview } from "@/dev/korean-topik";
import { TOPIK_BANK, TOPIK_PAPERS, findPaper, paperItems } from "../topik";
import { TOPIK_POINTS, TOPIK_TYPES, typeOfNumber, type PaperEntry, type TopikContent, type TopikPaper, type TopikPicture, type TopikSet } from "../topik-rules";

// TOPIK 的題目由 AI 寫進 topik.json 不經 build 這裡跑 check 的同一套檢查

const content = readTopik();
const lock = readTopikLock();

describe("TOPIK I 的題目與考卷", () => {
  it("格式、答案、選項、韓文欄、簡體字與「·」、配分與 id 都通過檢查", () => {
    expect(checkTopik(content, lock)).toEqual([]);
  });

  it("題型練習的題庫每個題型都有題目（聽力 8 種、閱讀 6 種），有一份完整卷", () => {
    expect(TOPIK_TYPES.filter((type) => !TOPIK_BANK.some((set) => set.type === type.id)).map((type) => type.id)).toEqual([]);
    expect(content.papers.filter((paper) => paper.kind === "full").length).toBeGreaterThan(0);
  });

  it("完整卷的題目不進題型練習與迷你模擬考的題庫，考完整卷時才第一次看到；每一回各自 70 題，不跟別回共用", () => {
    const fullPapers = TOPIK_PAPERS.filter((paper) => paper.kind === "full");
    const inFull = new Set(fullPapers.flatMap((paper) => [...paper.listen, ...paper.read].map((entry) => entry.q)));

    expect(fullPapers.map((paper) => paper.id)).toEqual(["full-01", "full-02"]);
    expect(inFull.size).toBe(70 * fullPapers.length);
    expect(TOPIK_BANK.flatMap((set) => set.questions).filter((id) => inFull.has(id))).toEqual([]);
  });

  it.each(["full-01", "full-02"])("%s 的第 57、58 題照正式考卷是兩篇各自獨立的排列題", (paperId) => {
    const items = paperItems(findPaper(paperId)!);
    const [q57, q58] = [items[56], items[57]];

    expect([q57.ask, q58.ask]).toEqual(["다음을 순서대로 맞게 나열한 것을 고르십시오.", "다음을 순서대로 맞게 나열한 것을 고르십시오."]);
    expect(q57.passage?.ko.map((line) => line.slice(0, 3))).toEqual(["(가)", "(나)", "(다)", "(라)"]);
    expect(q58.passage?.ko.map((line) => line.slice(0, 3))).toEqual(["(가)", "(나)", "(다)", "(라)"]);
    expect(q57.passage?.ko).not.toEqual(q58.passage?.ko);
  });

  it.each(["full-01", "full-02"])("%s 第 57、58 題的生詞各自用題目自己的，不會把另一篇的生詞混進來（第 2 輪盲審抓到電腦那篇列了搬家的詞）", (paperId) => {
    const items = paperItems(findPaper(paperId)!);
    const [q57, q58] = [items[56], items[57]];
    const set = content.sets.find((item) => item.id === q57.setId)!;

    expect(q57.words?.length).toBeGreaterThan(0);
    expect(q57.words).toEqual(set.questions[0].words);
    expect(q58.words).toEqual(set.questions[1].words);
    expect(q57.words).not.toEqual(q58.words);
  });

  it("公告與訊息的標題都有中文", () => {
    expect(content.sets.filter((set) => set.passage?.title && !set.passage.titleZh).map((set) => set.id)).toEqual([]);
  });

  it("topik.lock 只增不減：發過的題目與考卷都還在，或標了 retired", () => {
    const ids = new Set([...content.sets.flatMap((set) => set.questions.map((question) => `q:${question.id}`)), ...content.papers.map((paper) => `paper:${paper.id}`)]);
    const retired = new Set([...content.retired.questions.map((id) => `q:${id}`), ...content.retired.papers.map((id) => `paper:${id}`)]);

    expect(lock.filter((item) => !ids.has(item) && !retired.has(item))).toEqual([]);
    expect([...ids].filter((item) => !lock.includes(item))).toEqual([]);
  });
});

const picture = (alt: string, at: number): TopikPicture => ({ scene: "outdoor", items: [{ el: "woman", at }], alt });
const PICTURES = [picture("女子站在左邊", 0), picture("女子站在中間", 2), picture("女子站在右邊", 4), picture("女子站在偏左", 1)];

const listenSet: TopikSet = {
  id: "listen-place-001",
  type: "listen-place",
  script: [{ who: "w", ko: "어서 오세요. 돈을 찾고 싶으세요?", zh: "歡迎光臨，要領錢嗎？" }],
  words: [{ ko: "돈을 찾다", zh: "領錢" }],
  questions: [{ id: "listen-place-001", options: ["식당", "은행", "병원", "서점"], answer: 2, explain: "領錢是在銀行。" }],
};
const readSet: TopikSet = {
  id: "read-topic-001",
  type: "read-topic",
  passage: { form: "text", ko: ["저는 스무 살입니다."], zh: ["我二十歲。"] },
  words: [{ ko: "살", zh: "歲" }],
  questions: [{ id: "read-topic-001", options: ["나이", "이름", "주말", "날씨"], answer: 1, explain: "說的是年紀。" }],
};
const demo: TopikPaper = { id: "demo-01", title: "示範卷", kind: "demo", minutes: 10, listen: [{ q: "listen-place-001", points: 100 }], read: [{ q: "read-topic-001", points: 100 }] };
const LOCK = ["q:listen-place-001", "q:read-topic-001", "paper:demo-01"];

const small = (overrides: Partial<TopikContent> = {}): TopikContent => ({ sets: [listenSet, readSet], papers: [demo], retired: { questions: [], papers: [] }, ...overrides });
const withQuestion = (set: TopikSet, change: Partial<TopikSet["questions"][number]>): TopikSet => ({ ...set, questions: [{ ...set.questions[0], ...change }] });
const check = (overrides: Partial<TopikContent> = {}, lockLines = LOCK) => checkTopik(small(overrides), lockLines);

describe("TOPIK 題目的檢查擋得住", () => {
  it("合格的最小內容沒有問題", () => {
    expect(check()).toEqual([]);
  });

  it("答案不在四個選項裡、選項重複、不是四個", () => {
    expect(check({ sets: [withQuestion(listenSet, { answer: 5 }), readSet] })).toHaveLength(1);
    expect(check({ sets: [withQuestion(listenSet, { options: ["식당", "은행", "은행", "서점"] }), readSet] })).toHaveLength(1);
    expect(check({ sets: [withQuestion(listenSet, { options: ["식당", "은행", "병원"] }), readSet] })).toHaveLength(1);
  });

  it("韓文欄有漢字或中文：選項、對話稿、短文", () => {
    expect(check({ sets: [withQuestion(listenSet, { options: ["식당(餐廳)", "은행", "병원", "서점"] }), readSet] })).toHaveLength(1);
    expect(check({ sets: [{ ...listenSet, script: [{ who: "w", ko: "銀行에 가요.", zh: "去銀行。" }] }, readSet] })).toHaveLength(1);
    expect(check({ sets: [listenSet, { ...readSet, passage: { form: "text", ko: ["我是學生。"], zh: ["我是學生。"] } }] })).toHaveLength(1);
  });

  it("中文有簡體字或「·」：解說、對話稿的中文", () => {
    expect(check({ sets: [withQuestion(listenSet, { explain: "领钱是在银行。" }), readSet] })).toHaveLength(1);
    expect(check({ sets: [withQuestion(listenSet, { explain: "銀行·領錢" }), readSet] })).toHaveLength(1);
    expect(check({ sets: [{ ...listenSet, script: [{ who: "w", ko: "어서 오세요.", zh: "欢迎光临。" }] }, readSet] })).toHaveLength(1);
  });

  it("框起來的句子沒有中文、或混了中文", () => {
    expect(check({ sets: [listenSet, withQuestion(readSet, { quote: "저는 학생입니다." })] })).toHaveLength(1);
    expect(check({ sets: [listenSet, withQuestion(readSet, { quote: "저는 學生입니다.", quoteZh: "我是學生。" })] })).toHaveLength(1);
    expect(check({ sets: [listenSet, withQuestion(readSet, { quote: "저는 학생입니다.", quoteZh: "我是學生。" })] })).toEqual([]);
  });

  it("配分加起來不是 100", () => {
    expect(check({ papers: [{ ...demo, read: [{ q: "read-topic-001", points: 90 }] }] })).toHaveLength(1);
  });

  it("題目 id 重複、新的 id 沒寫進 topik.lock", () => {
    expect(check({ sets: [listenSet, listenSet, readSet] })).toEqual(expect.arrayContaining(["listen-place-001：題組的 id 重複", "listen-place-001：題目的 id 重複"]));
    expect(check({}, ["q:read-topic-001", "paper:demo-01"])).toEqual(["listen-place-001：沒有寫進 topik.lock"]);
  });

  it("發過的題目不見了又沒標 retired；標了 retired 的就可以", () => {
    const papers = [{ ...demo, listen: [] }];

    expect(check({ sets: [readSet], papers })).toEqual(expect.arrayContaining(["q:listen-place-001：在 topik.lock 裡卻不見了 拿掉的題目要標 retired"]));
    expect(check({ sets: [readSet], papers, retired: { questions: ["listen-place-001"], papers: [] } }).filter((problem) => problem.includes("topik.lock"))).toEqual([]);
  });

  it("聽力沒有對話稿、填空的短文沒有括號", () => {
    expect(check({ sets: [{ ...listenSet, script: undefined }, readSet] })).toHaveLength(1);
    const blank: TopikSet = { ...readSet, id: "read-blank-001", type: "read-blank", questions: [{ ...readSet.questions[0], id: "read-blank-001" }] };

    expect(checkTopik(small({ sets: [listenSet, blank], papers: [] }), [...LOCK, "q:read-blank-001"]).filter((problem) => problem.startsWith("read-blank"))).toEqual(["read-blank-001：填空的短文要剛好一個 ( )"]);
  });

  it("公告與訊息的標題沒有中文（站長要的：作答後的中文翻譯也要有標題）", () => {
    const notice: TopikSet = { ...readSet, passage: { form: "notice", title: "도서관 안내", ko: ["09:00 - 18:00"], zh: ["09:00～18:00"] } };

    expect(check({ sets: [listenSet, notice] })).toEqual(["read-topic-001：短文的標題沒有中文"]);
    expect(check({ sets: [listenSet, { ...notice, passage: { ...notice.passage!, titleZh: "圖書館使用說明" } }] })).toEqual([]);
  });

  it("第 57、58 題這種兩題各自一篇短文：題組不放短文，每題的短文照同樣的規則檢查", () => {
    const own = (ko: string) => ({ form: "text" as const, ko: [ko], zh: ["我是學生。"] });
    const pair = (first: string, second: string | null): TopikSet => ({
      id: "read-long-001",
      type: "read-long",
      questions: [first, second].map((ko, i) => ({ id: `read-long-001${"ab"[i]}`, ask: "다음을 순서대로 맞게 나열한 것을 고르십시오.", askZh: "選出排列順序正確的。", ...(ko ? { passage: own(ko) } : {}), words: [{ ko: "학생", zh: "學生" }], options: ["하나", "둘", "셋", "넷"], answer: 1, explain: "解說。" })),
    });
    const run = (set: TopikSet) => checkTopik(small({ sets: [set], papers: [] }), ["q:read-long-001a", "q:read-long-001b"]);

    expect(run(pair("저는 학생입니다.", "저는 회사원입니다."))).toEqual([]);
    expect(run(pair("저는 學生입니다.", "저는 회사원입니다."))).toHaveLength(1);
    expect(run(pair("저는 학생입니다.", null))).toEqual(["read-long-001b：閱讀要有短文"]);
    expect(checkTopik(small({ sets: [{ ...listenSet, questions: [{ ...listenSet.questions[0], passage: own("저는 학생입니다.") }] }], papers: [] }), ["q:listen-place-001"])).toEqual(["listen-place-001：聽力不放短文"]);
  });

  it("兩題各自一篇短文時，生詞也要寫在各自的題目上：題組的生詞會把兩篇的詞混在一起", () => {
    const question = (suffix: "a" | "b", words?: { ko: string; zh: string }[]) => ({
      id: `read-long-001${suffix}`,
      ask: "다음을 순서대로 맞게 나열한 것을 고르십시오.",
      askZh: "選出排列順序正確的。",
      passage: { form: "text" as const, ko: ["저는 학생입니다."], zh: ["我是學生。"] },
      ...(words ? { words } : {}),
      options: ["하나", "둘", "셋", "넷"],
      answer: 1,
      explain: "解說。",
    });
    const pair = (set: Partial<TopikSet>, a = question("a"), b = question("b")): TopikSet => ({ id: "read-long-001", type: "read-long", ...set, questions: [a, b] });
    const run = (set: TopikSet) => checkTopik(small({ sets: [set], papers: [] }), ["q:read-long-001a", "q:read-long-001b"]);
    const computer = [{ ko: "고치다", zh: "修理" }];
    const moving = [{ ko: "이사하다", zh: "搬家" }];

    expect(run(pair({ words: [...computer, ...moving] }))).toEqual(["read-long-001a：題目有自己的短文 生詞也要寫在這一題", "read-long-001b：題目有自己的短文 生詞也要寫在這一題"]);
    expect(run(pair({}, question("a", computer), question("b", moving)))).toEqual([]);
    expect(run(pair({ words: computer }, question("a", computer), question("b", moving)))).toEqual(["read-long-001：每題都有自己的生詞 題組的生詞用不到"]);
    expect(run(pair({}, question("a", [{ ko: "修理", zh: "修理" }]), question("b", moving)))).toHaveLength(1);
  });

  it("每個題組都要有生詞，題目各自有生詞的除外（第 4 輪：好幾組沒有生詞，作答後查不到詞）", () => {
    const noWords: TopikSet = { ...listenSet, words: undefined };
    const ownWords: TopikSet = { ...noWords, questions: [{ ...noWords.questions[0], words: [{ ko: "통장", zh: "存摺" }] }] };

    expect(check({ sets: [noWords, readSet] })).toEqual(["listen-place-001：題組沒有生詞"]);
    expect(check({ sets: [{ ...noWords, words: [] }, readSet] })).toEqual(["listen-place-001：題組沒有生詞"]);
    expect(check({ sets: [ownWords, readSet] })).toEqual([]);
  });

  it("看圖題：四張圖有一樣的、放在桌上卻沒有桌子、用了不認得的元件", () => {
    const pictureSet = (pictures: TopikPicture[]): TopikSet => ({ id: "listen-picture-001", type: "listen-picture", script: listenSet.script, words: listenSet.words, questions: [{ id: "listen-picture-001", pictures, answer: 1, explain: "看圖。" }] });
    const run = (pictures: TopikPicture[]) => checkTopik(small({ sets: [pictureSet(pictures)], papers: [] }), ["q:listen-picture-001"]);

    expect(run(PICTURES)).toEqual([]);
    expect(run([PICTURES[0], PICTURES[0], PICTURES[2], PICTURES[3]])).toEqual(expect.arrayContaining(["listen-picture-001：四張圖有一樣的"]));
    expect(run([{ ...PICTURES[0], items: [{ el: "cup", at: 1, on: "table" }] }, ...PICTURES.slice(1)])).toHaveLength(1);
    expect(run([{ ...PICTURES[0], items: [{ el: "cat", at: 1 } as unknown as TopikPicture["items"][number]] }, ...PICTURES.slice(1)])).toHaveLength(1);
  });
});

/** 一份完整的考卷 題號 1 到 70 照正式考卷的題型 配分照配分表 */
function fullContent(): { content: TopikContent; lock: string[] } {
  const sets: TopikSet[] = [];
  const entries: Record<"listen" | "read", PaperEntry[]> = { listen: [], read: [] };
  for (let no = 1; no <= 70; ) {
    const type = typeOfNumber(no)!;
    const id = `${type.id}-${String(no).padStart(3, "0")}`;
    const ids = type.perSet === 2 ? [`${id}a`, `${id}b`] : [id];
    sets.push({
      id,
      type: type.id,
      words: [{ ko: "학생", zh: "學生" }],
      ...(type.section === "listen" ? { script: [{ who: "m" as const, ko: "안녕하세요.", zh: "你好。" }] } : { passage: { form: "text" as const, ko: [type.id === "read-blank" ? "저는 ( )입니다." : "저는 학생입니다."], zh: ["我是學生。"] } }),
      questions: ids.map((qid) => ({
        id: qid,
        ...(type.ask === null ? { ask: "알맞은 것을 고르십시오.", askZh: "選出適當的。" } : {}),
        ...(type.id === "listen-picture" ? { pictures: PICTURES } : { options: ["하나", "둘", "셋", "넷"] }),
        answer: 1,
        explain: "解說。",
      })),
    });
    ids.forEach((qid, i) => entries[type.section].push({ q: qid, points: TOPIK_POINTS[no + i - 1] }));
    no += ids.length;
  }
  const paper: TopikPaper = { id: "full-01", title: "第 1 回", kind: "full", minutes: 100, ...entries };
  return { content: { sets, papers: [paper], retired: { questions: [], papers: [] } }, lock: [...sets.flatMap((set) => set.questions.map((question) => `q:${question.id}`)), "paper:full-01"] };
}

describe("完整的考卷：題號範圍與配分照正式考卷", () => {
  const full = fullContent();
  const withPaper = (change: (paper: TopikPaper) => TopikPaper) => checkTopik({ ...full.content, papers: [change(full.content.papers[0])] }, full.lock);

  it("照題號排、配分照配分表的 70 題沒有問題", () => {
    expect(checkTopik(full.content, full.lock)).toEqual([]);
  });

  it("第 7 題（在哪裡）與第 11 題（在說什麼）對調，兩題都不在自己的題號範圍", () => {
    const problems = withPaper((paper) => {
      const listen = [...paper.listen];
      [listen[6], listen[10]] = [{ ...listen[10], points: listen[6].points }, { ...listen[6], points: listen[10].points }];
      return { ...paper, listen };
    });

    expect(problems).toEqual(expect.arrayContaining(["卷 full-01 第 7 題 listen-topic-011：第 7 題要是在哪裡", "卷 full-01 第 11 題 listen-place-007：第 11 題要是在說什麼"]));
  });

  it("第 1 題與第 3 題的配分對調（加起來還是 100）：第 1 題照配分表是 4 分", () => {
    const problems = withPaper((paper) => ({ ...paper, listen: paper.listen.map((entry, i) => (i === 0 ? { ...entry, points: 3 } : i === 2 ? { ...entry, points: 4 } : entry)) }));

    expect(problems).toEqual(["卷 full-01 第 1 題 listen-reply-001：配分照正式考卷是 4 分", "卷 full-01 第 3 題 listen-reply-003：配分照正式考卷是 3 分"]);
  });

  it("長文同一組的兩題被拆開", () => {
    const problems = withPaper((paper) => {
      const read = [...paper.read];
      [read[19], read[20]] = [read[20], read[19]];
      return { ...paper, read };
    });

    expect(problems.some((problem) => problem.includes("同一組"))).toBe(true);
  });

  it("完整的卷子少一題", () => {
    expect(withPaper((paper) => ({ ...paper, read: paper.read.slice(0, 39) }))).toEqual(expect.arrayContaining(["卷 full-01：完整的卷子是聽力 30 題 閱讀 40 題"]));
  });
});

describe("盲審檔：一題一筆照 id 排，切成幾份時同一組的兩題不拆開", () => {
  it("quiz 沒有答案、解說與中文翻譯；content 有", () => {
    const [quiz] = topikForReview(small(), "quiz");
    const [full] = topikForReview(small(), "content");

    expect(Object.keys(quiz)).not.toEqual(expect.arrayContaining(["answer"]));
    expect(JSON.stringify(quiz)).not.toContain("歡迎光臨");
    expect(full).toMatchObject({ answer: 2, explain: "領錢是在銀行。" });
  });

  it("標題的中文只在 content；每題自己的短文兩種都有", () => {
    const notice: TopikSet = { ...readSet, passage: { form: "notice", title: "도서관 안내", titleZh: "圖書館使用說明", ko: ["09:00 - 18:00"], zh: ["09:00～18:00"] } };
    const own: TopikSet = { ...readSet, passage: undefined, questions: [{ ...readSet.questions[0], passage: { form: "text", ko: ["저는 회사원입니다."], zh: ["我是上班族。"] } }] };

    expect(JSON.stringify(topikForReview(small({ sets: [notice] }), "quiz"))).not.toContain("圖書館使用說明");
    expect(topikForReview(small({ sets: [notice] }), "content")[0]).toMatchObject({ passage: { title: "도서관 안내", titleZh: "圖書館使用說明" } });
    expect(topikForReview(small({ sets: [own] }), "quiz")[0]).toMatchObject({ passage: { ko: ["저는 회사원입니다."] } });
  });

  it("題目自己的生詞只在 content，而且用題目自己的、不用題組的", () => {
    const own: TopikSet = { ...readSet, passage: undefined, words: [{ ko: "학생", zh: "學生" }], questions: [{ ...readSet.questions[0], passage: { form: "text", ko: ["저는 회사원입니다."], zh: ["我是上班族。"] }, words: [{ ko: "회사원", zh: "上班族" }] }] };

    expect(topikForReview(small({ sets: [own] }), "content")[0]).toMatchObject({ words: [{ ko: "회사원", zh: "上班族" }] });
    expect(topikForReview(small({ sets: [own] }), "quiz")[0]).not.toHaveProperty("words");
  });

  it("切開的地方剛好在兩題一組的中間時往後挪", () => {
    const items = ["a", "b", "b", "c", "d", "d", "e", "f"].map((set) => ({ set }));
    const parts = splitForReview(items, 2);

    expect(parts.map((part) => part.length)).toEqual([4, 4]);
    expect(splitForReview(items.slice(0, 6), 2).map((part) => part.map((item) => item.set).join(""))).toEqual(["abb", "cdd"]);
    expect(splitForReview(["a", "a", "b", "b"].map((set) => ({ set })), 3).flat()).toHaveLength(4);
  });
});
