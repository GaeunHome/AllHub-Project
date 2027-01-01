import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { koreanCards, koreanDays, koreanProgress } from "../../data/schema";
import { VOCAB_ORDER } from "../../lib/vocab-index";
import { cachedDueCards, cachedGrammarCards, cachedLearnedIds, cachedSummary } from "../cached";
import { syncStudy, type Answer, type ProgressEntry } from "../sync";

// 站長通過的規劃 文法課第一次及格就排進間隔複習 一課一張卡 g:<課 id> 存在 korean_cards
// 單字的到期張數 學過幾張不算文法卡

const getDb = setupTestDb();

// 台北 12/3 上午 10 點
const NOW = new Date("2026-12-03T02:00:00Z");
const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;
const at = (offsetMinutes: number) => new Date(NOW.getTime() + offsetMinutes * MINUTE).toISOString();
const plusDay = (iso: string) => new Date(Date.parse(iso) + DAY_MINUTES * MINUTE).toISOString();

const GRAMMAR = "grammar-ipnida";
const OTHER_GRAMMAR = "grammar-aseo";
const lesson = (score: number, minutes: number, id = GRAMMAR): ProgressEntry => ({ item: `lesson:${id}`, score, at: at(minutes) });
const review = (rating: Answer["rating"], minutes: number, id = GRAMMAR): Answer => ({ card: `g:${id}`, rating, at: at(minutes) });
const sync = (userId: string, batch: { answers?: Answer[]; progress?: ProgressEntry[] }) => syncStudy(userId, { answers: batch.answers ?? [], progress: batch.progress ?? [] }, NOW);

const cardOf = async (userId: string, id = GRAMMAR) => (await getDb().select().from(koreanCards).where(and(eq(koreanCards.userId, userId), eq(koreanCards.cardId, `g:${id}`))))[0];
const daysOf = async (userId: string) => getDb().select({ day: koreanDays.day, reviews: koreanDays.reviews, newCards: koreanDays.newCards, lessons: koreanDays.lessons }).from(koreanDays).where(eq(koreanDays.userId, userId));

/** 上線前及格的課 只有進度 沒有卡 */
const passedBefore = (userId: string, id: string, minutes: number) => getDb().insert(koreanProgress).values({ userId, itemId: `lesson:${id}`, bestScore: 90, attempts: 1, completedAt: new Date(at(minutes)), updatedAt: new Date(at(minutes)) });

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("文法課及格就排進間隔複習", () => {
  it("第一次及格：同一個交易建 g: 卡，已經是複習、間隔 1 天、及格隔天到期", async () => {
    const result = await sync(alice, { progress: [lesson(60, -30), lesson(83, -10)] });

    expect(result.scheduled).toBe(1);
    const card = await cardOf(alice);
    expect(card).toMatchObject({ state: 1, intervalDays: 1, ease: 2500, reps: 0, lapses: 0 });
    expect(card.dueAt.toISOString()).toBe(plusDay(at(-10)));
    expect(card.lastReviewedAt.toISOString()).toBe(at(-10));
  });

  it("文法 3 級的兩段（第七、八段）也是文法課：及格就建卡、可以複習", async () => {
    const level3 = ["grammar-geot-gatda", "grammar-nyago-hada"];
    const result = await sync(alice, { progress: level3.map((id) => lesson(90, -2 * DAY_MINUTES, id)) });

    expect(result.scheduled).toBe(2);
    expect(await sync(alice, { answers: [review(3, -10, level3[1])] })).toMatchObject({ saved: 1, rejected: 0 });
    expect(await cardOf(alice, level3[1])).toMatchObject({ state: 1, intervalDays: 3, reps: 1 });
  });

  it("文法 4 級的兩段（第九、十段）也是文法課：及格就建卡", async () => {
    const result = await sync(alice, { progress: [lesson(90, -10, "grammar-neunda"), lesson(90, -5, "grammar-l-subakke")] });

    expect(result.scheduled).toBe(2);
  });

  it("文法 5、6 級（第十一、十二段）也是文法課：及格就建卡", async () => {
    const result = await sync(alice, { progress: [lesson(90, -10, "grammar-eumeuro"), lesson(90, -5, "grammar-n-chae")] });

    expect(result.scheduled).toBe(2);
  });

  it("沒及格不建卡；字母與發音規則的課及格也不建卡", async () => {
    const result = await sync(alice, { progress: [lesson(50, -10), lesson(100, -5, "rule-liaison")] });

    expect(result.scheduled).toBe(0);
    expect(await getDb().select().from(koreanCards)).toEqual([]);
  });

  it("複習過的課再上一次又及格：不重設複習的進度", async () => {
    await sync(alice, { progress: [lesson(90, -3 * DAY_MINUTES)] });
    await sync(alice, { answers: [review(3, -DAY_MINUTES)] });
    const before = await cardOf(alice);

    const result = await sync(alice, { progress: [lesson(100, -5)] });

    expect(result.scheduled).toBe(0);
    expect(await cardOf(alice)).toEqual(before);
  });
});

describe("文法複習的作答", () => {
  it("記得：間隔 1 → 3 天；算一次複習，不算新單字（不會吃掉每天的新單字）", async () => {
    await sync(alice, { progress: [lesson(90, -2 * DAY_MINUTES)] });

    const result = await sync(alice, { answers: [review(3, -10)] });

    expect(result).toMatchObject({ saved: 1, rejected: 0 });
    const card = await cardOf(alice);
    expect(card).toMatchObject({ state: 1, intervalDays: 3, reps: 1 });
    expect(card.dueAt.toISOString()).toBe(new Date(Date.parse(at(-10)) + 3 * DAY_MINUTES * MINUTE).toISOString());
    expect(await daysOf(alice)).toContainEqual({ day: "2026-12-03", reviews: 1, newCards: 0, lessons: 0 });
  });

  it("上線前已經及格、還沒有卡的課：第一次複習當成及格那一刻排進來的卡，困難是 2 天、熟練度 2.35", async () => {
    await passedBefore(alice, OTHER_GRAMMAR, -5 * DAY_MINUTES);

    const result = await sync(alice, { answers: [review(2, -10, OTHER_GRAMMAR)] });

    expect(result).toMatchObject({ saved: 1, rejected: 0 });
    expect(await cardOf(alice, OTHER_GRAMMAR)).toMatchObject({ state: 1, intervalDays: 2, ease: 2350, reps: 1 });
    expect(await daysOf(alice)).toEqual([{ day: "2026-12-03", reviews: 1, newCards: 0, lessons: 0 }]);
  });

  it("忘記：熟練度降 0.2、隔天再複習", async () => {
    await sync(alice, { progress: [lesson(90, -2 * DAY_MINUTES)] });

    await sync(alice, { answers: [review(1, -10)] });

    const card = await cardOf(alice);
    expect(card).toMatchObject({ state: 1, intervalDays: 1, ease: 2300, lapses: 1 });
    expect(card.dueAt.toISOString()).toBe(plusDay(at(-10)));
  });

  it("不收：沒及格過的課、不存在的課、不是文法課、評分 4（文法複習沒有簡單）；別人及格的課也不算自己的", async () => {
    await sync(alice, { progress: [lesson(90, -60), lesson(90, -60, "rule-liaison")] });
    await sync(bob, { progress: [lesson(90, -60, OTHER_GRAMMAR)] });

    const result = await sync(alice, { answers: [review(3, -10, OTHER_GRAMMAR), review(3, -10, "grammar-nope"), review(3, -10, "rule-liaison"), review(4, -10)] });

    expect(result).toMatchObject({ saved: 0, rejected: 4 });
    expect(await cardOf(alice, OTHER_GRAMMAR)).toBeUndefined();
    expect(await cardOf(alice)).toMatchObject({ reps: 0 });
  });

  it("重送同一批只算一次", async () => {
    await sync(alice, { progress: [lesson(90, -2 * DAY_MINUTES)] });
    await sync(alice, { answers: [review(3, -10)] });
    const before = await cardOf(alice);

    const again = await sync(alice, { answers: [review(3, -10)] });

    expect(again).toMatchObject({ saved: 0, skipped: 1 });
    expect(await cardOf(alice)).toEqual(before);
  });
});

describe("讀取：單字與文法分開算", () => {
  it("單字的到期張數、學過幾張與要複習的卡不算文法卡；文法卡另外讀，含還沒有卡的及格課，只有自己的", async () => {
    const [word] = VOCAB_ORDER;
    await sync(alice, { answers: [{ card: word, rating: 4, at: at(-60) }], progress: [lesson(90, -60), lesson(90, -60, "rule-liaison")] });
    await passedBefore(alice, OTHER_GRAMMAR, -5 * DAY_MINUTES);
    await sync(bob, { progress: [lesson(90, -60, "grammar-do")] });

    const summary = await cachedSummary(alice);
    expect(summary.learned).toBe(1);
    expect(Object.values(summary.dueByDay)).toEqual([1]);
    expect((await cachedDueCards(alice, "2026-12-30")).map((card) => card.card)).toEqual([word]);
    expect(await cachedLearnedIds(alice)).toEqual([word]);

    const grammar = await cachedGrammarCards(alice);
    expect(grammar.map((card) => card.card).sort()).toEqual([`g:${OTHER_GRAMMAR}`, `g:${GRAMMAR}`]);
    expect(grammar.find((card) => card.card === `g:${OTHER_GRAMMAR}`)).toMatchObject({ state: 1, intervalDays: 1, reps: 0, dueAt: plusDay(at(-5 * DAY_MINUTES)), lastReviewedAt: null });
    expect(grammar.find((card) => card.card === `g:${GRAMMAR}`)).toMatchObject({ reps: 0, dueAt: plusDay(at(-60)), lastReviewedAt: at(-60) });
  });
});
