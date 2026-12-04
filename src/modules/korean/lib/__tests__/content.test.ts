import { describe, expect, it } from "vitest";
import { checkLessons, checkVocab, phoneticProblems, pronClaims, readIndex, readLessonLock, readLessons, readLock, readVocabFiles, simplifiedIn } from "@/dev/korean-content";
import type { LessonContent, PronItem } from "../lesson-rules";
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

  it("lessons.lock 只增不減：發過的課都還在，或標了 retired", () => {
    const items = new Set(content.lessons.map((lesson) => `lesson:${lesson.id}`));
    const retired = new Set(content.retired.map((id) => `lesson:${id}`));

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
