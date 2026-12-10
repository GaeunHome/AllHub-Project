import { describe, expect, it } from "vitest";
import { GRAMMAR_DAILY, grammarCardId, grammarDueToday, lessonOfGrammarCard, pickGrammarItems, type GrammarCard } from "../grammar-review";

// 站長通過的規劃 一課一張卡 一課抽 3 題 每天最多 5 課 上線前已經及格的課照上限慢慢排進來

const card = (lesson: string, dueAt: string, extra: Partial<GrammarCard> = {}): GrammarCard => ({
  card: grammarCardId(lesson),
  state: 1,
  step: 0,
  intervalDays: 1,
  ease: 2500,
  reps: 0,
  lapses: 0,
  dueAt,
  lastReviewedAt: null,
  ...extra,
});

describe("文法卡的 id", () => {
  it("g: 加課的 id，拿得回課的 id；單字卡不是文法卡", () => {
    expect(grammarCardId("grammar-aseo")).toBe("g:grammar-aseo");
    expect(lessonOfGrammarCard("g:grammar-aseo")).toBe("grammar-aseo");
    expect(lessonOfGrammarCard("w:17287")).toBeNull();
  });
});

describe("一課抽 3 題：照複習過幾次輪著挑，全部輪過才重複", () => {
  const six = ["a", "b", "c", "d", "e", "f"];
  const seven = [...six, "g"];

  it("6 題的課：第 1 次 abc、第 2 次 def、第 3 次又是 abc", () => {
    expect([0, 1, 2].map((reps) => pickGrammarItems(six, reps).join(""))).toEqual(["abc", "def", "abc"]);
  });

  it("7 題的課：第 3 次接著出 g 再回到 ab", () => {
    expect([0, 1, 2].map((reps) => pickGrammarItems(seven, reps).join(""))).toEqual(["abc", "def", "gab"]);
  });
});

describe("今天要複習的課", () => {
  // 台北 12/10 晚上 8 點
  const TODAY = "2026-12-10";

  it("到期日照台北日期算：UTC 15:59 還是台北 12/10，16:00 已經是 12/11", () => {
    const due = grammarDueToday([card("grammar-a", "2026-12-10T15:59:00.000Z"), card("grammar-b", "2026-12-10T16:00:00.000Z")], TODAY);

    expect(due.map((row) => row.card)).toEqual(["g:grammar-a"]);
  });

  it("一天最多 5 課，最早到期的先複習，其他排到之後（上線前已經及格的課也照這樣慢慢排進來）", () => {
    const cards = Array.from({ length: 8 }, (_, i) => card(`grammar-${"hgfedcba"[i]}`, `2026-12-0${i + 1}T01:00:00.000Z`));

    const due = grammarDueToday(cards, TODAY);

    expect(GRAMMAR_DAILY).toBe(5);
    expect(due.map((row) => row.card)).toEqual(["g:grammar-h", "g:grammar-g", "g:grammar-f", "g:grammar-e", "g:grammar-d"]);
  });

  it("今天已經複習過 2 課（台北日期）：只剩 3 課；今天才及格、還沒複習過的不算", () => {
    const reviewed = { reps: 1, lastReviewedAt: "2026-12-10T03:00:00.000Z" };
    const cards = [
      card("grammar-done1", "2026-12-12T03:00:00.000Z", reviewed),
      card("grammar-done2", "2026-12-11T03:00:00.000Z", reviewed),
      card("grammar-passed", "2026-12-11T05:00:00.000Z", { lastReviewedAt: "2026-12-10T05:00:00.000Z" }),
      ...["a", "b", "c", "d"].map((id) => card(`grammar-${id}`, "2026-12-09T01:00:00.000Z")),
    ];

    expect(grammarDueToday(cards, TODAY).map((row) => row.card)).toEqual(["g:grammar-a", "g:grammar-b", "g:grammar-c"]);
  });

  it("昨天複習的不算今天的量", () => {
    const cards = [card("grammar-y", "2026-12-12T03:00:00.000Z", { reps: 1, lastReviewedAt: "2026-12-09T15:00:00.000Z" }), ...["a", "b", "c", "d", "e"].map((id) => card(`grammar-${id}`, "2026-12-09T01:00:00.000Z"))];

    expect(grammarDueToday(cards, TODAY)).toHaveLength(5);
  });
});
