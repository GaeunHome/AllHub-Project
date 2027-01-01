import { describe, expect, it } from "vitest";
import { checkLessons, checkShadowing, checkVocab, codesOfOtherLevels, phoneticProblems, pronClaims, pronProblems, readIndex, readLessonLock, readLessons, readLock, readShadowing, readVocabFiles, simplifiedIn } from "@/dev/korean-content";
import { sourceNote, type LessonContent, type PronItem } from "../lesson-rules";
import { COURSE_STAGES } from "../lessons";
import type { ShadowContent, ShadowSet } from "../shadowing-rules";
import { VOCAB_LOADERS } from "../content/vocab/loaders";
import type { VocabEntry, VocabIndex } from "../vocab";

// 規劃的〈內容的產生與審查〉 詞庫只能用 src/dev/korean-content.ts 產生 這裡用同一套檢查

const index = readIndex();
const files = readVocabFiles(index);
const lock = readLock();
const entries = Object.values(files).flat();

describe("詞庫的內容", () => {
  it("格式、id、簡體字、「·」與例句來源都通過檢查", () => {
    expect(entries.length).toBeGreaterThan(900);
    expect(checkVocab(index, files, lock)).toEqual([]);
  });

  it("ids.lock 只增不減、不重複：發過的 id 都還在詞庫裡，拿掉的要標 retired", () => {
    const active = new Set(entries.map((entry) => entry.id));
    const retired = new Set(index.retired);

    expect(new Set(lock).size).toBe(lock.length);
    expect(lock.filter((id) => !active.has(id) && !retired.has(id))).toEqual([]);
    expect([...active].filter((id) => !lock.includes(id))).toEqual([]);
  });

  it("每個例句都有來源，Tatoeba 的留著句子編號", () => {
    const examples = entries.flatMap((entry) => (entry.ex ? [entry.ex] : []));

    expect(examples.length).toBeGreaterThan(500);
    expect(examples.filter((ex) => !/^(?:krdict|tatoeba:\d+)$/.test(ex.src))).toEqual([]);
  });

  it("瀏覽器載入得到每一個詞庫檔：loaders.ts 跟 index.json 列的檔一樣", () => {
    expect(Object.keys(VOCAB_LOADERS).sort()).toEqual(Object.keys(index.files).sort());
  });
});

describe("詞庫的檢查擋得住", () => {
  const entry: VocabEntry = { id: "w:17287", ko: "가게", pos: "名詞", zh: "商店、店鋪", pron: "가게", level: "A", ex: { ko: "가게 문을 열었어요.", zh: "店開門了。", src: "krdict" } };
  const one = (overrides: Partial<VocabEntry>) => checkVocab({ files: { "a-001": ["w:17287"] }, retired: [] }, { "a-001": [{ ...entry, ...overrides }] }, ["w:17287"]);

  it("中文欄的簡體字（照 macOS ICU 的繁簡轉換）", () => {
    expect(simplifiedIn("商店、店铺")).toEqual(["铺"]);
    expect(simplifiedIn("台灣的捷運很乾淨")).toEqual([]);
    expect(one({ zh: "商店、店铺" })).toHaveLength(1);
    expect(one({ ex: { ...entry.ex!, zh: "我们去商店。" } })).toHaveLength(1);
  });

  it("「·」與沒有來源的例句", () => {
    expect(one({ zh: "商店·店鋪" })).toHaveLength(1);
    expect(one({ ex: { ...entry.ex!, src: "" } })).toHaveLength(1);
  });

  it("韓文欄有別的文字", () => {
    expect(one({ ko: "가게(店)" })).toHaveLength(1);
  });

  it("發過的 id 不見了又沒標 retired；標了 retired 的就可以", () => {
    const empty: VocabIndex = { files: { "a-001": [] }, retired: [] };

    expect(checkVocab(empty, { "a-001": [] }, ["w:17287"])).toEqual(["w:17287：在 ids.lock 裡卻不見了 拿掉的詞要標 retired"]);
    expect(checkVocab({ ...empty, retired: ["w:17287"] }, { "a-001": [] }, ["w:17287"])).toEqual([]);
  });

  it("新的 id 沒寫進 ids.lock、或 ids.lock 有重複", () => {
    expect(checkVocab({ files: { "a-001": ["w:17287"] }, retired: [] }, { "a-001": [entry] }, [])).toHaveLength(1);
    expect(checkVocab({ files: { "a-001": ["w:17287"] }, retired: [] }, { "a-001": [entry] }, ["w:17287", "w:17287"])).toHaveLength(1);
  });
});

describe("整理 B 級時不拿 A 級發過的詞條（卡片 id 不能重用）", () => {
  const twoLevels: VocabIndex = { files: { "a-001": ["w:27260", "w:74178"], "a-002": ["w:71280"], "b-001": ["w:53068"] }, retired: [] };

  it("B 級的同形詞（말05 馬、밤02 栗子、쉬다04 呼吸）不會對到 A 級已經用掉的詞條", () => {
    expect([...codesOfOtherLevels(twoLevels, "B")].sort()).toEqual(["27260", "71280", "74178"]);
  });

  it("重新整理 A 級時不排除 A 級自己的詞條，只排除別的等級的", () => {
    expect([...codesOfOtherLevels(twoLevels, "A")]).toEqual(["53068"]);
  });
});

describe("字母課與發音規則課的內容", () => {
  const content = readLessons();
  const lessonLock = readLessonLock();

  it("格式、選項、簡體字與「·」都通過檢查：字母 5 課、發音規則 10 課", () => {
    expect(content.lessons.filter((lesson) => lesson.stage === 1)).toHaveLength(5);
    expect(content.lessons.filter((lesson) => lesson.stage === 2)).toHaveLength(10);
    expect(checkLessons(content, lessonLock)).toEqual([]);
  });

  it("每一課都有另一個 AI 盲審的紀錄（規劃的〈內容的產生與審查〉）：第 1 輪看過全部的題目", () => {
    expect(content.lessons.filter((lesson) => !lesson.review?.length).map((lesson) => lesson.id)).toEqual([]);
    expect(content.lessons.every((lesson) => lesson.review![0].round === 1)).toBe(true);
  });

  it("文法 1 級兩段各 12 課（站長定的課綱），每課 5 到 8 題、3 到 6 句例句", () => {
    const grammar = content.lessons.filter((lesson) => lesson.quiz.kind === "grammar");

    expect(grammar.filter((lesson) => lesson.stage === 3)).toHaveLength(12);
    expect(grammar.filter((lesson) => lesson.stage === 4)).toHaveLength(12);
  });

  it("文法 2 級兩段各 12 課（站長定的課綱，2026-12-04）：連接與經驗、能力義務與請求", () => {
    const grammar = content.lessons.filter((lesson) => lesson.quiz.kind === "grammar");

    expect(grammar.filter((lesson) => lesson.stage === 5)).toHaveLength(12);
    expect(grammar.filter((lesson) => lesson.stage === 6)).toHaveLength(12);
  });

  it("文法 3 級兩段各 12 課（站長通過的課綱，2026-12-10）：推測原因與時間、變化目的與轉述", () => {
    const grammar = content.lessons.filter((lesson) => lesson.quiz.kind === "grammar");

    expect(grammar.filter((lesson) => lesson.stage === 7)).toHaveLength(12);
    expect(grammar.filter((lesson) => lesson.stage === 8)).toHaveLength(12);
  });

  it("文法 4 級兩段各 12 課（站長通過的課綱，2027-01-01）：原因讓步與對比、被動使動與書面表達", () => {
    const grammar = content.lessons.filter((lesson) => lesson.quiz.kind === "grammar");

    expect(grammar.filter((lesson) => lesson.stage === 9)).toHaveLength(12);
    expect(grammar.filter((lesson) => lesson.stage === 10)).toHaveLength(12);
  });

  it("文法 5、6 級各一段 12 課（站長通過的課綱，2027-01-01）：判斷與條件、正式與書面語", () => {
    const grammar = content.lessons.filter((lesson) => lesson.quiz.kind === "grammar");

    expect(grammar.filter((lesson) => lesson.stage === 11)).toHaveLength(12);
    expect(grammar.filter((lesson) => lesson.stage === 12)).toHaveLength(12);
  });

  it("課程地圖十二段都開放，每一課都在地圖上（文法 5、6 級各一段）", () => {
    expect(COURSE_STAGES.map((stage) => [stage.no, stage.lessons.length])).toEqual([
      [1, 5],
      [2, 10],
      [3, 12],
      [4, 12],
      [5, 12],
      [6, 12],
      [7, 12],
      [8, 12],
      [9, 12],
      [10, 12],
      [11, 12],
      [12, 12],
    ]);
    expect(COURSE_STAGES.slice(4, 6).map((stage) => stage.title)).toEqual(["文法 2 級：連接與經驗", "文法 2 級：能力、義務與請求"]);
    expect(COURSE_STAGES.slice(6, 8).map((stage) => stage.title)).toEqual(["文法 3 級：推測、原因與時間", "文法 3 級：變化、目的與轉述"]);
    expect(COURSE_STAGES.slice(8, 10).map((stage) => stage.title)).toEqual(["文法 4 級：原因、讓步與對比", "文法 4 級：被動、使動與書面表達"]);
    expect(COURSE_STAGES.slice(10).map((stage) => stage.title)).toEqual(["文法 5 級：判斷與條件", "文法 6 級：正式與書面語"]);
    expect(COURSE_STAGES.flatMap((stage) => stage.lessons).length).toBe(content.lessons.length);
  });

  it("Tatoeba 的例句都記了句子編號與作者帳號（CC BY 2.0 FR 要標出處），其他的標 ai", () => {
    const sentences = content.lessons.flatMap((lesson) => lesson.sentences ?? []);

    expect(sentences.filter((sentence) => sentence.src.startsWith("tatoeba:")).length).toBeGreaterThan(sentences.length / 2);
    expect(sentences.filter((sentence) => !(/^tatoeba:\d+$/.test(sentence.src) && sentence.by) && sentence.src !== "ai")).toEqual([]);
  });

  it("lessons.lock 只增不減：發過的課與跟讀的組都還在，或標了 retired", () => {
    const shadowing = readShadowing();
    const items = new Set([...content.lessons.map((lesson) => `lesson:${lesson.id}`), ...shadowing.sets.map((set) => `shadow:${set.id}`)]);
    const retired = new Set([...content.retired.map((id) => `lesson:${id}`), ...shadowing.retired.map((id) => `shadow:${id}`)]);

    expect(lessonLock.filter((item) => !items.has(item) && !retired.has(item))).toEqual([]);
    expect([...items].filter((item) => !lessonLock.includes(item))).toEqual([]);
  });

  it("例詞與題目的念法都記了辭典的詞條；跟詞庫裡同一個詞條（辭典的發音欄位）一樣", () => {
    const vocabPron = new Map(entries.map((entry) => [entry.id, entry.pron]));
    const claims = pronClaims(content);
    const shared = claims.filter((claim) => vocabPron.has(`w:${claim.code}`));

    expect(claims.length).toBeGreaterThan(100);
    expect(shared.length).toBeGreaterThan(20);
    expect(shared.filter((claim) => vocabPron.get(`w:${claim.code}`) !== claim.pron).map((claim) => `${claim.ko} [${claim.pron}]`)).toEqual([]);
  });
});

describe("念法的選項要是音標形式（標準發音法：照讀法念出來就是它自己）", () => {
  it("收音只能是 7 個代表音：꼿、밭、앞 不是", () => {
    expect(phoneticProblems("꼿")).toHaveLength(1);
    expect(phoneticProblems("밭")).toHaveLength(1);
    expect(phoneticProblems("앞문").length).toBeGreaterThan(0);
  });

  it("ㅇ 以外的收音後面不能接 ㅇ（早就連音了）；ㅇ 收音接 ㅇ 可以（강아지）", () => {
    expect(phoneticProblems("직업")).toHaveLength(1);
    expect(phoneticProblems("지반일")).toHaveLength(1);
    expect(phoneticProblems("강아지")).toEqual([]);
  });

  it("一念就會變的連接也不是：낙시 念起來是 낙씨、압문 是 암문、급행 是 그팽、관리 是 괄리、국립 的 ㄹ 念 ㄴ", () => {
    for (const text of ["낙시", "압문", "급행", "관리", "칼날", "국립"]) expect(phoneticProblems(text), text).toHaveLength(1);
  });

  it("辭典的念法都是音標形式：지겁、안따、학꾜、장년、실라、가치、추카、한녀름", () => {
    for (const text of ["지겁", "안따", "학꾜", "장년", "실라", "가치", "추카", "한녀름"]) expect(phoneticProblems(text), text).toEqual([]);
  });
});

describe("課的檢查擋得住", () => {
  const item: PronItem = { ko: "직업", zh: "職業", answer: "지겁", options: ["지겁", "지컵", "직껍", "징넙"], explain: "收音搬到下一個字", src: "krdict:83178" };
  const lesson = (overrides: Partial<PronItem> = {}, extra: Partial<LessonContent["lessons"][number]> = {}): LessonContent => ({
    lessons: [{ id: "rule-liaison", stage: 2, title: "連音", ko: "연음", heading: "收音搬到下一個字", body: ["說明"], quiz: { kind: "pron", items: [{ ...item, ...overrides }] }, ...extra }],
    retired: [],
  });
  const check = (content: LessonContent) => checkLessons(content, ["lesson:rule-liaison"]);

  it("寫好的通過", () => {
    expect(check(lesson())).toEqual([]);
  });

  it("答案不在選項裡、選項重複、選項不是四個", () => {
    expect(check(lesson({ answer: "지거" }))).toHaveLength(1);
    expect(check(lesson({ options: ["지겁", "지겁", "지컵", "징넙"] }))).toHaveLength(1);
    expect(check(lesson({ options: ["지겁", "지컵", "징넙"] }))).toHaveLength(1);
  });

  it("念法沒有記辭典的詞條、選項夾了括號", () => {
    expect(check(lesson({ src: "ai" }))).toHaveLength(1);
    expect(check(lesson({ options: ["[지겁]", "지컵", "직껍", "징넙"], answer: "[지겁]" })).length).toBeGreaterThan(0);
  });

  it("選項照韓文讀法念出來跟另一個一樣：原本的拼寫（직업 念起來就是 지겁）、念起來一樣的母音（왜 외 웨）", () => {
    expect(check(lesson({ options: ["지겁", "직업", "지컵", "징넙"] }))).toHaveLength(1);
    expect(check(lesson({ ko: "와", answer: "와", options: ["와", "왜", "외", "워"] }))).toHaveLength(1);
  });

  it("中文有簡體字或「·」", () => {
    expect(check(lesson({ zh: "职业" }))).toHaveLength(1);
    expect(check(lesson({}, { body: ["收音·連音"] }))).toHaveLength(1);
  });

  it("新的課沒寫進 lessons.lock；發過的課不見了又沒標 retired", () => {
    expect(checkLessons(lesson(), [])).toHaveLength(1);
    expect(checkLessons({ lessons: [], retired: [] }, ["lesson:rule-liaison"])).toHaveLength(1);
    expect(checkLessons({ lessons: [], retired: ["rule-liaison"] }, ["lesson:rule-liaison"])).toEqual([]);
  });
});

describe("文法課的檢查擋得住", () => {
  const base: LessonContent["lessons"][number] = {
    id: "grammar-ayo",
    stage: 3,
    title: "해요體",
    ko: "-아요/어요",
    heading: "怎麼接",
    body: ["說明"],
    forms: ["어요", "아요", "셔요", "가요"],
    sentences: [
      { ko: "저는 커피를 마셔요.", zh: "我喝咖啡。", mark: ["마셔요"], src: "ai" },
      { ko: "빵을 먹어요.", zh: "吃麵包。", mark: ["먹어요"], src: "tatoeba:1", by: "someone" },
      { ko: "학교에 가요.", zh: "去學校。", mark: ["가요"], src: "ai" },
    ],
    quiz: {
      kind: "grammar",
      items: [
        { type: "fill", ko: "빵을 ___.", zh: "吃麵包。", answer: "먹어요", options: ["먹어요", "먹아요", "머거요", "먹해요"], explain: "說明" },
        { type: "choice", prompt: "哪一個對？", answer: "와요", options: ["와요", "오아요", "오요", "워요"], explain: "說明" },
        { type: "order", zh: "我喝咖啡。", answer: "저는 커피를 마셔요.", chunks: ["저는", "커피를", "마셔요."], explain: "說明" },
        { type: "fill", ko: "책을 ___.", zh: "讀書。", answer: "읽어요", options: ["읽어요", "읽아요", "일거요", "읽해요"], explain: "說明" },
        { type: "fill", ko: "물을 ___.", zh: "喝水。", answer: "마셔요", options: ["마셔요", "마사요", "마시아요", "머셔요"], explain: "說明" },
      ],
    },
  };
  const check = (overrides: Partial<LessonContent["lessons"][number]>) => checkLessons({ lessons: [{ ...base, ...overrides }], retired: [] }, ["lesson:grammar-ayo"]);
  const items = base.quiz.kind === "grammar" ? base.quiz.items : [];

  it("寫好的通過", () => {
    expect(check({})).toEqual([]);
  });

  it("文法 2 到 6 級的八段（stage 5–12）也算文法課；文法課放到字母或發音規則的段擋下", () => {
    expect(check({ stage: 5 })).toEqual([]);
    expect(check({ stage: 6 })).toEqual([]);
    expect(check({ stage: 7 })).toEqual([]);
    expect(check({ stage: 8 })).toEqual([]);
    expect(check({ stage: 9 })).toEqual([]);
    expect(check({ stage: 10 })).toEqual([]);
    expect(check({ stage: 11 })).toEqual([]);
    expect(check({ stage: 12 })).toEqual([]);
    expect(check({ stage: 2 }).length).toBeGreaterThan(0);
  });

  it("例句沒有這一課的形式、標的字不在句子裡、Tatoeba 的例句沒有作者", () => {
    const [first, ...rest] = base.sentences!;
    expect(check({ sentences: [{ ...first, mark: ["커피를"] }, ...rest] })).toHaveLength(1);
    expect(check({ sentences: [{ ...first, mark: ["먹어요"] }, ...rest] })).toHaveLength(1);
    expect(check({ sentences: [{ ...first, src: "tatoeba:5" }, ...rest] })).toHaveLength(1);
  });

  it("排序的詞塊拼不回答案、也算對的順序不是詞塊的另一種排法", () => {
    const order = { type: "order" as const, zh: "我喝咖啡。", answer: "저는 커피를 마셔요.", chunks: ["저는", "커피를", "마셔요."], explain: "說明" };
    expect(check({ quiz: { kind: "grammar", items: [...items.slice(0, 2), { ...order, answer: "저는 커피 마셔요." }, ...items.slice(3)] } })).toHaveLength(1);
    expect(check({ quiz: { kind: "grammar", items: [...items.slice(0, 2), { ...order, accept: ["커피를 저는 마셔요"] }, ...items.slice(3)] } })).toHaveLength(1);
  });

  it("填空沒有空格、答案不在選項裡、選項有韓文以外的字", () => {
    const fill = items[0];
    expect(check({ quiz: { kind: "grammar", items: [{ ...fill, ko: "빵을 먹어요." } as typeof fill, ...items.slice(1)] } })).toHaveLength(1);
    expect(check({ quiz: { kind: "grammar", items: [{ ...fill, answer: "먹었어요" } as typeof fill, ...items.slice(1)] } })).toHaveLength(1);
    expect(check({ quiz: { kind: "grammar", items: [{ ...fill, options: ["먹어요", "eat", "머거요", "먹해요"] } as typeof fill, ...items.slice(1)] } })).toHaveLength(1);
  });

  it("練習少於 5 題", () => {
    expect(check({ quiz: { kind: "grammar", items: items.slice(0, 4) } })).toHaveLength(1);
  });
});

describe("跟讀的句子", () => {
  const shadowing = readShadowing();
  const lessons = readLessons();
  const sentences = shadowing.sets.flatMap((set) => set.sentences);

  it("格式、念法、簡體字與「·」都通過檢查：每組 6 到 8 句，照文法課的順序由淺到深", () => {
    expect(shadowing.sets.length).toBeGreaterThanOrEqual(6);
    expect(checkShadowing(shadowing, readLessonLock(), lessons)).toEqual([]);
  });

  it("句子大多從盲審過的文法課例句挑，來源與作者跟文法課的同一句一樣（Tatoeba 的原句不改，中文可以為跟讀重寫）；每句都標了練的文法課（第 2 輪盲審）", () => {
    const grammar = new Map(lessons.lessons.flatMap((lesson) => (lesson.sentences ?? []).map((sentence) => [sentence.ko, sentence] as const)));
    const grammarIds = new Set(lessons.lessons.filter((lesson) => lesson.quiz.kind === "grammar").map((lesson) => lesson.id));
    const picked = sentences.filter((sentence) => grammar.has(sentence.ko));

    expect(picked.length).toBeGreaterThan(sentences.length * 0.9);
    expect(picked.filter((sentence) => grammar.get(sentence.ko)!.src !== sentence.src || grammar.get(sentence.ko)!.by !== sentence.by)).toEqual([]);
    expect(sentences.filter((sentence) => !sentence.lesson || !grammarIds.has(sentence.lesson))).toEqual([]);
  });

  it("Tatoeba 的句子都記了句子編號與作者帳號（CC BY 2.0 FR 要標出處），其他的標 ai", () => {
    expect(sentences.filter((sentence) => !(/^tatoeba:\d+$/.test(sentence.src) && sentence.by) && !(sentence.src === "ai" && sentence.by === undefined))).toEqual([]);
  });

  it("句子旁 i 圓圈的來源一則不超過 40 字（站長的規則，算法同 info-tip-text.test.ts），作者照 CC BY 寫完整不截斷，文法課的例句也一樣", () => {
    const tatoeba = [...lessons.lessons.flatMap((lesson) => lesson.sentences ?? []), ...sentences].filter((sentence) => sentence.src.startsWith("tatoeba:"));

    expect(tatoeba.length).toBeGreaterThan(50);
    expect(tatoeba.filter((sentence) => !sourceNote(sentence).includes(` ${sentence.by} `) || !sourceNote(sentence).includes("CC BY 2.0 FR"))).toEqual([]);
    expect(tatoeba.map((sentence) => sourceNote(sentence)).filter((note) => note.replace(/\s+/g, "").length > 40)).toEqual([]);
  });

  it("每組都有另一個 AI 盲審的紀錄（規劃的〈內容的產生與審查〉）：第 1 輪起依序排", () => {
    expect(shadowing.sets.filter((set) => !set.review?.length).map((set) => set.id)).toEqual([]);
    expect(shadowing.sets.every((set) => set.review![0].round === 1)).toBe(true);
  });
});

describe("句子的念法也是音標形式（標準發音法），字與字之間照韓文的空格分開", () => {
  it("每個詞照 phoneticProblems 檢查：한구거를 공부하고 이써요 通過，寫成原本的拼寫不通過", () => {
    expect(pronProblems("한구거를 공부하고 이써요")).toEqual([]);
    expect(pronProblems("한국어를 공부하고 있어요").length).toBeGreaterThan(0);
  });

  it("連著念的兩個詞之間照樣會變：몇 시 念 [멷 씨]、밥 먹어요 念 [밤 머거요]、못 해요 念 [모 태요]", () => {
    expect(pronProblems("멷 시")).toHaveLength(1);
    expect(pronProblems("멷 씨")).toEqual([]);
    expect(pronProblems("밥 머거요")).toHaveLength(1);
    expect(pronProblems("밤 머거요")).toEqual([]);
    expect(pronProblems("몯 해요")).toHaveLength(1);
  });

  it("括號、標點與連續的空格不行", () => {
    expect(pronProblems("[방 이써요]").length).toBeGreaterThan(0);
    expect(pronProblems("방 이써요.").length).toBeGreaterThan(0);
    expect(pronProblems("방  이써요").length).toBeGreaterThan(0);
  });
});

describe("跟讀的檢查擋得住", () => {
  const sentence = { ko: "방 있어요?", pron: "방 이써요", zh: "有房間嗎？", src: "ai", lesson: "grammar-isseoyo" };
  const set = (overrides: Partial<ShadowSet> = {}): ShadowSet => ({ id: "set-01", title: "有沒有", sentences: Array.from({ length: 6 }, (_, i) => ({ ...sentence, ko: `${"방".repeat(i + 1)} 있어요?`, pron: `${"방".repeat(i + 1)} 이써요` })), ...overrides });
  const grammarLesson = (id: string, sentences: LessonContent["lessons"][number]["sentences"] = []): LessonContent["lessons"][number] => ({ id, stage: 3, title: "", heading: "", body: [], sentences, quiz: { kind: "grammar", items: [] } });
  const grammar: LessonContent = {
    lessons: [grammarLesson("grammar-isseoyo", [{ ko: "교실에 아무도 없어요.", zh: "教室裡一個人也沒有。", mark: ["없어요"], src: "tatoeba:13576001", by: "LeviHighway" }]), grammarLesson("grammar-e")],
    retired: [],
  };
  const check = (content: ShadowContent, lock = ["shadow:set-01"]) => checkShadowing(content, lock, grammar);
  const withFirst = (overrides: Partial<ShadowSet["sentences"][number]>) => set({ sentences: [{ ...set().sentences[0], ...overrides }, ...set().sentences.slice(1)] });

  it("寫好的通過", () => {
    expect(check({ sets: [set()], retired: [] })).toEqual([]);
  });

  it("一組少於 6 句或多於 8 句", () => {
    expect(check({ sets: [set({ sentences: set().sentences.slice(0, 5) })], retired: [] })).toHaveLength(1);
  });

  it("念法不是音標形式、詞數跟韓文對不上", () => {
    expect(check({ sets: [withFirst({ pron: "방 있어요" })], retired: [] }).length).toBeGreaterThan(0);
    expect(check({ sets: [withFirst({ pron: "방이써요" })], retired: [] })).toHaveLength(1);
  });

  it("另一種念法也要是音標形式、詞數對得上，跟念法一樣的不用寫", () => {
    expect(check({ sets: [withFirst({ alt: "방 있어요" })], retired: [] }).length).toBeGreaterThan(0);
    expect(check({ sets: [withFirst({ alt: "방 이써요" })], retired: [] })).toHaveLength(1);
    expect(check({ sets: [withFirst({ alt: "방 이서요" })], retired: [] })).toEqual([]);
  });

  it("說明是空的、有簡體字或超過 40 字（跟 i 圓圈同一條規則）", () => {
    expect(check({ sets: [withFirst({ note: "" })], retired: [] })).toHaveLength(1);
    expect(check({ sets: [withFirst({ note: "这里多念一个 ㄴ" })], retired: [] })).toHaveLength(1);
    expect(check({ sets: [withFirst({ note: "收音念成代表音".repeat(6) })], retired: [] })).toHaveLength(1);
  });

  it("Tatoeba 的句子沒有作者、中文有簡體字", () => {
    expect(check({ sets: [withFirst({ src: "tatoeba:5" })], retired: [] })).toHaveLength(1);
    expect(check({ sets: [withFirst({ zh: "有房间吗？" })], retired: [] })).toHaveLength(1);
  });

  it("沒標練的是哪一課文法課、標的不是文法課；跟文法課同一句卻改了來源", () => {
    expect(check({ sets: [withFirst({ lesson: undefined })], retired: [] })).toHaveLength(1);
    expect(check({ sets: [withFirst({ lesson: "rule-liaison" })], retired: [] })).toHaveLength(1);
    expect(check({ sets: [withFirst({ ko: "교실에 아무도 없어요.", pron: "교시레 아무도 업써요" })], retired: [] })).toHaveLength(1);
  });

  it("組照文法課的順序排：後一組教到的課比前一組早", () => {
    const later = set({ sentences: set().sentences.map((item) => ({ ...item, lesson: "grammar-e" })) });
    const earlier = set({ id: "set-02", sentences: set().sentences.map((item) => ({ ...item, ko: item.ko.replace("있어요", "있어요!"), lesson: "grammar-isseoyo" })) });

    expect(check({ sets: [later, earlier], retired: [] }, ["shadow:set-01", "shadow:set-02"])).toHaveLength(1);
    expect(check({ sets: [earlier, later], retired: [] }, ["shadow:set-01", "shadow:set-02"])).toEqual([]);
  });

  it("新的組沒寫進 lessons.lock；發過的組不見了又沒標 retired", () => {
    expect(check({ sets: [set()], retired: [] }, [])).toHaveLength(1);
    expect(check({ sets: [], retired: [] })).toHaveLength(1);
    expect(check({ sets: [], retired: ["set-01"] })).toEqual([]);
  });
});
