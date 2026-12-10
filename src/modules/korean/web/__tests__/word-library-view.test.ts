import { describe, expect, it } from "vitest";
import type { VocabEntry } from "../../lib/vocab";
import type { WordCard } from "../../service/words";
import { filterWords, pageOf, withKnown, wordStatus } from "../word-library-view";

// 站長通過的單字庫頁 搜尋韓文或中文 狀態篩選 一頁 50 個 已經會了用 korean_cards.known

const entry = (id: string, ko: string, zh: string): VocabEntry => ({ id, ko, zh, pos: "名詞", pron: ko, level: "A" });

const ENTRIES: VocabEntry[] = [entry("w:1", "날씨", "天氣"), entry("w:2", "좋다", "好、喜歡"), entry("w:3", "정말", "真的、真正"), entry("w:4", "오늘", "今天"), entry("w:5", "내일", "明天")];

const card = (id: string, overrides: Partial<WordCard> = {}): WordCard => ({ card: id, state: 1, dueAt: "2026-12-06T02:00:00.000Z", known: false, reps: 3, ...overrides });

// 날씨 複習中 좋다 標了已經會了 오늘 學習中 정말 與 내일 還沒學
const CARDS = new Map([card("w:1"), card("w:2", { known: true }), card("w:4", { state: 0, reps: 1 })].map((row) => [row.card, row]));

const koOf = (list: readonly VocabEntry[]) => list.map((item) => item.ko);

describe("單字庫的篩選：搜尋韓文或中文，狀態分全部、還沒學、學習中、已經會了", () => {
  it("沒有搜尋、選全部時照詞庫的順序列出每一個", () => {
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "", filter: "all" }))).toEqual(["날씨", "좋다", "정말", "오늘", "내일"]);
  });

  it("還沒學是沒有列的；學習中是有列、沒標已經會了的（不管到期了沒）；已經會了是標了的", () => {
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "", filter: "new" }))).toEqual(["정말", "내일"]);
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "", filter: "learning" }))).toEqual(["날씨", "오늘"]);
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "", filter: "known" }))).toEqual(["좋다"]);
  });

  it("搜尋韓文：打「날」找到 날씨；前後的空白不算", () => {
    expect(koOf(filterWords(ENTRIES, CARDS, { query: " 날 ", filter: "all" }))).toEqual(["날씨"]);
  });

  it("搜尋中文：打「天」找到天氣、今天、明天，打「喜歡」找到 좋다", () => {
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "天", filter: "all" }))).toEqual(["날씨", "오늘", "내일"]);
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "喜歡", filter: "all" }))).toEqual(["좋다"]);
  });

  it("搜尋與狀態一起篩：打「天」又選還沒學，只剩 내일", () => {
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "天", filter: "new" }))).toEqual(["내일"]);
  });

  it("輸入法組出的韓文是拆開的字母（NFD）也找得到", () => {
    expect(koOf(filterWords(ENTRIES, CARDS, { query: "날씨".normalize("NFD"), filter: "all" }))).toEqual(["날씨"]);
  });

  it("都對不上時是空的", () => {
    expect(filterWords(ENTRIES, CARDS, { query: "咖啡", filter: "all" })).toEqual([]);
  });
});

describe("分頁：一頁 50 個", () => {
  const list = Array.from({ length: 962 }, (_, i) => i + 1);

  it("初級 A 962 個分成 20 頁，第 1 頁是第 1–50 個", () => {
    expect(pageOf(list, 1)).toMatchObject({ page: 1, pages: 20, from: 1, to: 50, total: 962 });
    expect(pageOf(list, 1).items).toHaveLength(50);
  });

  it("第 2 頁是第 51–100 個，最後一頁是第 951–962 個（12 個）", () => {
    expect(pageOf(list, 2)).toMatchObject({ from: 51, to: 100 });
    expect(pageOf(list, 2).items[0]).toBe(51);
    const last = pageOf(list, 20);
    expect(last).toMatchObject({ page: 20, from: 951, to: 962 });
    expect(last.items).toHaveLength(12);
  });

  it("篩選後變少時，超過的頁數退回最後一頁；小於 1 的當第 1 頁", () => {
    expect(pageOf(list.slice(0, 120), 5)).toMatchObject({ page: 3, pages: 3, from: 101, to: 120 });
    expect(pageOf(list, 0)).toMatchObject({ page: 1, from: 1 });
  });

  it("沒有結果時只有一頁、從第 0 個到第 0 個", () => {
    expect(pageOf([], 3)).toMatchObject({ items: [], page: 1, pages: 1, from: 0, to: 0, total: 0 });
  });
});

describe("每一列的狀態：照台北日期寫下次什麼時候複習", () => {
  // 台北 12/3
  const TODAY = "2026-12-03";

  it("沒有列是還沒學，標了已經會了的不管進度都寫已經會了", () => {
    expect(wordStatus(undefined, TODAY)).toBe("還沒學");
    expect(wordStatus(card("w:1", { known: true }), TODAY)).toBe("已經會了");
    expect(wordStatus(card("w:1", { state: 0, known: true, reps: 0 }), TODAY)).toBe("已經會了");
  });

  it("學習中（0）與重新學習（2）寫學習中", () => {
    expect(wordStatus(card("w:1", { state: 0 }), TODAY)).toBe("學習中");
    expect(wordStatus(card("w:1", { state: 2 }), TODAY)).toBe("學習中");
  });

  it("複習中的卡：台北 12/3 晚上 11:59 到期是今天，12/4 凌晨 0:00 到期是明天（UTC 還是 12/3）", () => {
    expect(wordStatus(card("w:1", { dueAt: "2026-12-03T15:59:00.000Z" }), TODAY)).toBe("下次：今天");
    expect(wordStatus(card("w:1", { dueAt: "2026-12-03T16:00:00.000Z" }), TODAY)).toBe("下次：明天");
  });

  it("台北 12/6 晚上 11:59 到期是 3 天後；已經過期的算今天", () => {
    expect(wordStatus(card("w:1", { dueAt: "2026-12-06T15:59:00.000Z" }), TODAY)).toBe("下次：3 天後");
    expect(wordStatus(card("w:1", { dueAt: "2026-11-28T02:00:00.000Z" }), TODAY)).toBe("下次：今天");
  });
});

describe("按「已經會了」先換好畫面，跟伺服器同一套規則", () => {
  const NOW = new Date("2026-12-03T02:00:00Z");
  const list = [...CARDS.values()];

  it("還沒學的標成已經會了：多一列，標了已經會了、還沒複習過", () => {
    expect(withKnown(list, "w:3", true, NOW)).toContainEqual({ card: "w:3", state: 0, dueAt: NOW.toISOString(), known: true, reps: 0 });
  });

  it("學過的標成已經會了：只換已經會了，進度不變；取消時換回來，進度也不變", () => {
    const marked = withKnown(list, "w:1", true, NOW);
    expect(marked.find((row) => row.card === "w:1")).toEqual({ ...card("w:1"), known: true });

    expect(withKnown(marked, "w:1", false, NOW).find((row) => row.card === "w:1")).toEqual(card("w:1"));
  });

  it("只是標了才有的列（還沒複習過）取消後拿掉，回到還沒學", () => {
    const marked = withKnown(list, "w:3", true, NOW);

    expect(withKnown(marked, "w:3", false, NOW)).toEqual(list);
  });

  it("沒有列的取消不變", () => {
    expect(withKnown(list, "w:5", false, NOW)).toEqual(list);
  });
});
