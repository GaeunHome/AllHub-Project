import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { insertTestUsers, logStatements, setupTestDb } from "@/dev/test-db";
import { koreanCards, koreanDays, koreanProgress, koreanSettings } from "../../data/schema";
import { VOCAB_ORDER } from "../../lib/vocab-index";
import { cachedProgress, cachedSummary } from "../cached";
import { syncAnswers, syncStudy, type Answer, type ProgressEntry } from "../sync";

const getDb = setupTestDb();

// 台北 12/3 上午 10 點
const NOW = new Date("2026-12-03T02:00:00Z");
const [CARD, OTHER_CARD] = VOCAB_ORDER;
const MINUTE = 60_000;
const at = (offsetMinutes: number) => new Date(NOW.getTime() + offsetMinutes * MINUTE).toISOString();
const answer = (rating: Answer["rating"], minutes: number, card = CARD): Answer => ({ card, rating, at: at(minutes) });

const cardOf = async (userId: string, card = CARD) => (await getDb().select().from(koreanCards).where(and(eq(koreanCards.userId, userId), eq(koreanCards.cardId, card))))[0];
const daysOf = async (userId: string) => (await getDb().select({ day: koreanDays.day, reviews: koreanDays.reviews, newCards: koreanDays.newCards }).from(koreanDays).where(eq(koreanDays.userId, userId))).sort((a, b) => a.day.localeCompare(b.day));
const settingsOf = async (userId: string) => (await getDb().select().from(koreanSettings).where(eq(koreanSettings.userId, userId)))[0];

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("作答整批同步：伺服器照作答時間用 SM-2 重算", () => {
  it("新卡按記得兩次：第二步 10 分鐘後，再記得畢業成 1 天後到期，算一張新單字兩題複習", async () => {
    const result = await syncAnswers(alice, [answer(3, -12), answer(3, -2)], NOW);

    expect(result).toMatchObject({ saved: 2, skipped: 0, rejected: 0 });
    const card = await cardOf(alice);
    expect(card).toMatchObject({ state: 1, intervalDays: 1, ease: 2500, reps: 2, lapses: 0 });
    expect(card.dueAt.toISOString()).toBe(new Date(Date.parse(at(-2)) + 86_400_000).toISOString());
    expect(card.lastReviewedAt.toISOString()).toBe(at(-2));
    expect(await daysOf(alice)).toEqual([{ day: "2026-12-03", reviews: 2, newCards: 1 }]);
  });

  it("同一批送來的順序亂掉時照作答時間排：先記得再記得，結果跟照順序送一樣", async () => {
    await syncAnswers(alice, [answer(3, -2), answer(3, -12)], NOW);

    expect(await cardOf(alice)).toMatchObject({ state: 1, intervalDays: 1, reps: 2 });
  });

  it("重送同一批只算一次：卡片與每天的題數都不變", async () => {
    const batch = [answer(3, -12), answer(3, -2)];
    await syncAnswers(alice, batch, NOW);
    const before = await cardOf(alice);

    const again = await syncAnswers(alice, batch, NOW);

    expect(again).toMatchObject({ saved: 0, skipped: 2 });
    expect(await cardOf(alice)).toEqual(before);
    expect(await daysOf(alice)).toEqual([{ day: "2026-12-03", reviews: 2, newCards: 1 }]);
  });

  it("兩台裝置交錯送出：已經算過更晚的作答後，另一台晚送的較早作答不再算", async () => {
    await syncAnswers(alice, [answer(3, -30), answer(3, -10)], NOW);
    const late = await syncAnswers(alice, [answer(1, -20)], NOW);

    expect(late).toMatchObject({ saved: 0, skipped: 1 });
    expect(await cardOf(alice)).toMatchObject({ state: 1, lapses: 0, reps: 2 });
  });

  it("不認得的卡、時間格式不對、超過 14 天前或 5 分鐘後的那一題丟掉，其他照收", async () => {
    const result = await syncAnswers(
      alice,
      [answer(3, -1), { card: "w:999999999999", rating: 3, at: at(-1) }, { card: OTHER_CARD, rating: 3, at: "昨天" }, answer(3, -15 * 24 * 60, OTHER_CARD), answer(3, 6, OTHER_CARD)],
      NOW,
    );

    expect(result).toMatchObject({ saved: 1, rejected: 4 });
    expect((await getDb().select().from(koreanCards)).map((row) => row.cardId)).toEqual([CARD]);
  });

  it("回傳這批卡的新狀態與伺服器時間（瀏覽器用來校正）", async () => {
    const result = await syncAnswers(alice, [answer(4, -1)], NOW);

    expect(result.serverTime).toBe(NOW.toISOString());
    expect(result.cards).toEqual([{ card: CARD, state: 1, step: 0, intervalDays: 4, ease: 2500, reps: 1, lapses: 0, dueAt: new Date(Date.parse(at(-1)) + 4 * 86_400_000).toISOString() }]);
  });
});

describe("擁有權（IDOR）", () => {
  it("A 送 B 也有的卡：只建立或改到 A 自己的列，B 的列不變", async () => {
    await syncAnswers(bob, [answer(4, -30)], NOW);
    const bobBefore = await cardOf(bob);

    await syncAnswers(alice, [answer(1, -1)], NOW);

    expect(await cardOf(bob)).toEqual(bobBefore);
    expect(await cardOf(alice)).toMatchObject({ state: 0, reps: 1 });
    expect(await daysOf(bob)).toEqual([{ day: "2026-12-03", reviews: 1, newCards: 1 }]);
  });

  it("A 讀不到 B 的到期數、學過的張數與連續天數", async () => {
    await syncAnswers(bob, [answer(3, -30), answer(3, -20, OTHER_CARD)], NOW);

    const mine = await cachedSummary(alice);

    expect(mine).toMatchObject({ dueByDay: {}, days: [], learned: 0, streak: { days: 0, best: 0, last: null } });
    expect((await cachedSummary(bob)).learned).toBe(2);
  });
});

describe("連續天數（台北日期）", () => {
  it("跨過台北午夜（UTC 16:00）前後各答一題算兩天，連續 2 天", async () => {
    const night = new Date("2026-12-02T16:30:00Z");
    await syncAnswers(alice, [{ card: CARD, rating: 3, at: "2026-12-02T15:59:00Z" }, { card: OTHER_CARD, rating: 3, at: "2026-12-02T16:01:00Z" }], night);

    expect(await daysOf(alice)).toEqual([
      { day: "2026-12-02", reviews: 1, newCards: 1 },
      { day: "2026-12-03", reviews: 1, newCards: 1 },
    ]);
    expect(await settingsOf(alice)).toMatchObject({ streakDays: 2, bestStreak: 2, lastStudyOn: "2026-12-03" });
  });

  it("中間空一天就從 1 重新算，最長紀錄留著", async () => {
    await getDb().insert(koreanSettings).values({ userId: alice, streakDays: 5, bestStreak: 5, lastStudyOn: "2026-12-01" });

    await syncAnswers(alice, [answer(3, -1)], NOW);

    expect(await settingsOf(alice)).toMatchObject({ streakDays: 1, bestStreak: 5, lastStudyOn: "2026-12-03" });
  });

  it("另一台裝置晚送的前一天作答：每天的題數照算，連續天數不變", async () => {
    await getDb().insert(koreanSettings).values({ userId: alice, streakDays: 3, bestStreak: 3, lastStudyOn: "2026-12-03" });

    await syncAnswers(alice, [{ card: CARD, rating: 3, at: "2026-12-02T05:00:00Z" }], NOW);

    expect(await settingsOf(alice)).toMatchObject({ streakDays: 3, lastStudyOn: "2026-12-03" });
    expect(await daysOf(alice)).toEqual([{ day: "2026-12-02", reviews: 1, newCards: 1 }]);
  });

  it("每日新單字的設定在第一次存檔時用預設的 10 建列", async () => {
    await syncAnswers(alice, [answer(3, -1)], NOW);

    expect(await settingsOf(alice)).toMatchObject({ dailyNew: 10 });
  });
});

describe("每天的學習量留 400 天", () => {
  it("同步時刪掉自己超過 400 天的列，第 400 天還在，別人的不動", async () => {
    await getDb()
      .insert(koreanDays)
      .values([
        { userId: alice, day: "2025-10-28", reviews: 1 },
        { userId: alice, day: "2025-10-29", reviews: 1 },
        { userId: bob, day: "2025-10-28", reviews: 1 },
      ]);

    await syncAnswers(alice, [answer(3, -1)], NOW);

    expect((await daysOf(alice)).map((row) => row.day)).toEqual(["2025-10-29", "2026-12-03"]);
    expect((await daysOf(bob)).map((row) => row.day)).toEqual(["2025-10-28"]);
  });
});

describe("課的分數（korean_progress）", () => {
  const LESSON = "lesson:rule-liaison";
  const lesson = (score: number, minutes: number, item = LESSON): ProgressEntry => ({ item, score, at: at(minutes) });
  const sync = (userId: string, progress: ProgressEntry[]) => syncStudy(userId, { answers: [], progress }, NOW);
  const progressOf = async (userId: string, item = LESSON) => (await getDb().select().from(koreanProgress).where(and(eq(koreanProgress.userId, userId), eq(koreanProgress.itemId, item))))[0];
  const lessonsOf = async (userId: string) => (await getDb().select({ day: koreanDays.day, lessons: koreanDays.lessons }).from(koreanDays).where(eq(koreanDays.userId, userId))).sort((a, b) => a.day.localeCompare(b.day));

  it("上了三次 60、90、70 分：最高分 90、三次，第一次及格（80 分以上）是 90 分那一次", async () => {
    const result = await sync(alice, [lesson(60, -30), lesson(90, -20), lesson(70, -10)]);

    expect(result.progress).toEqual({ saved: 3, skipped: 0, rejected: 0 });
    const row = await progressOf(alice);
    expect(row).toMatchObject({ bestScore: 90, attempts: 3 });
    expect(row.completedAt?.toISOString()).toBe(at(-20));
  });

  it("沒及格的只記最高分與次數，completed_at 是空的；之後及格才記下", async () => {
    await sync(alice, [lesson(50, -30)]);
    expect(await progressOf(alice)).toMatchObject({ bestScore: 50, attempts: 1, completedAt: null });

    await sync(alice, [lesson(80, -5)]);
    expect((await progressOf(alice)).completedAt?.toISOString()).toBe(at(-5));
  });

  it("重送同一批只算一次：次數與每天上了幾課不變", async () => {
    const batch = [lesson(85, -10)];
    await sync(alice, batch);

    const again = await sync(alice, batch);

    expect(again.progress).toEqual({ saved: 0, skipped: 1, rejected: 0 });
    expect(await progressOf(alice)).toMatchObject({ bestScore: 85, attempts: 1 });
    expect(await lessonsOf(alice)).toEqual([{ day: "2026-12-03", lessons: 1 }]);
  });

  it("不認得的課、時間超過 14 天前或 5 分鐘後的那一筆丟掉，其他照收", async () => {
    const result = await sync(alice, [lesson(90, -1), lesson(90, -1, "lesson:rule-unknown"), lesson(90, -1, "w:1"), lesson(90, -15 * 24 * 60, "lesson:letters-vowels"), lesson(90, 6, "lesson:letters-vowels")]);

    expect(result.progress).toEqual({ saved: 1, skipped: 0, rejected: 4 });
    expect((await getDb().select().from(koreanProgress)).map((row) => row.itemId)).toEqual([LESSON]);
  });

  it("上完一課算那天有學：每天上了幾課加一，連續天數也算", async () => {
    await getDb().insert(koreanSettings).values({ userId: alice, streakDays: 2, bestStreak: 2, lastStudyOn: "2026-12-02" });

    await sync(alice, [lesson(90, -1)]);

    expect(await lessonsOf(alice)).toEqual([{ day: "2026-12-03", lessons: 1 }]);
    expect(await settingsOf(alice)).toMatchObject({ streakDays: 3, lastStudyOn: "2026-12-03" });
  });

  it("作答與課的分數同一批送來：兩邊都存，同一天的作答與課分開累加", async () => {
    const result = await syncStudy(alice, { answers: [answer(3, -2)], progress: [lesson(90, -1)] }, NOW);

    expect(result).toMatchObject({ saved: 1, progress: { saved: 1 } });
    expect(await daysOf(alice)).toEqual([{ day: "2026-12-03", reviews: 1, newCards: 1 }]);
    expect(await lessonsOf(alice)).toEqual([{ day: "2026-12-03", lessons: 1 }]);
  });

  it("擁有權：A 上同一課只改到 A 自己的列，B 的分數與次數不變，A 讀不到 B 的進度", async () => {
    await sync(bob, [lesson(95, -30)]);
    const bobBefore = await progressOf(bob);

    await sync(alice, [lesson(40, -1)]);

    expect(await progressOf(bob)).toEqual(bobBefore);
    expect(await cachedProgress(alice)).toEqual([{ item: LESSON, bestScore: 40, attempts: 1, completedAt: null, updatedAt: at(-1) }]);
    expect(await cachedProgress(bob)).toEqual([{ item: LESSON, bestScore: 95, attempts: 1, completedAt: at(-30), updatedAt: at(-30) }]);
  });
});

describe("跟讀的自評（korean_progress 每組一列）", () => {
  const SET = "shadow:set-01";
  const practice = (score: number, minutes: number, item = SET): ProgressEntry => ({ item, score, at: at(minutes) });
  const sync = (userId: string, progress: ProgressEntry[]) => syncStudy(userId, { answers: [], progress }, NOW);
  const rowOf = async (userId: string, item = SET) => (await getDb().select().from(koreanProgress).where(and(eq(koreanProgress.userId, userId), eq(koreanProgress.itemId, item))))[0];

  it("規劃寫跟讀存最近一次的自評：先 100 再 50 存 50、兩次，completed_at 是第一次練完的時間", async () => {
    const result = await sync(alice, [practice(100, -30), practice(50, -10)]);

    expect(result.progress).toEqual({ saved: 2, skipped: 0, rejected: 0 });
    const row = await rowOf(alice);
    expect(row).toMatchObject({ bestScore: 50, attempts: 2 });
    expect(row.completedAt?.toISOString()).toBe(at(-30));
    expect(row.updatedAt.toISOString()).toBe(at(-10));
  });

  it("自評都是再練一次（0 分）也算練完那一組", async () => {
    await sync(alice, [practice(0, -5)]);

    expect((await rowOf(alice)).completedAt?.toISOString()).toBe(at(-5));
  });

  it("另一台裝置晚送的較早一次不蓋掉最近一次的自評", async () => {
    await sync(alice, [practice(50, -10)]);

    const late = await sync(alice, [practice(100, -30)]);

    expect(late.progress).toEqual({ saved: 0, skipped: 1, rejected: 0 });
    expect(await rowOf(alice)).toMatchObject({ bestScore: 50, attempts: 1 });
  });

  it("練完一組算那天有學：每天的 lessons 加一，連續天數也算", async () => {
    await getDb().insert(koreanSettings).values({ userId: alice, streakDays: 1, bestStreak: 1, lastStudyOn: "2026-12-02" });

    await sync(alice, [practice(50, -1)]);

    expect(await getDb().select({ day: koreanDays.day, lessons: koreanDays.lessons }).from(koreanDays).where(eq(koreanDays.userId, alice))).toEqual([{ day: "2026-12-03", lessons: 1 }]);
    expect(await settingsOf(alice)).toMatchObject({ streakDays: 2, lastStudyOn: "2026-12-03" });
  });

  it("不認得的組丟掉，其他照收", async () => {
    const result = await sync(alice, [practice(50, -1), practice(50, -1, "shadow:set-99"), practice(50, -1, "shadow:")]);

    expect(result.progress).toEqual({ saved: 1, skipped: 0, rejected: 2 });
  });

  it("擁有權：A 練同一組只改到 A 自己的列，B 的自評不變", async () => {
    await sync(bob, [practice(100, -30)]);
    const bobBefore = await rowOf(bob);

    await sync(alice, [practice(0, -1)]);

    expect(await rowOf(bob)).toEqual(bobBefore);
    expect(await rowOf(alice)).toMatchObject({ bestScore: 0, attempts: 1 });
  });
});

describe("資料庫的參數", () => {
  it("SQL 裡的時間都是 ISO 字串：正式環境的 postgres-js 不轉 Date 物件", async () => {
    await getDb().insert(koreanDays).values({ userId: alice, day: "2025-01-01", reviews: 1 });
    const statements = logStatements(getDb());

    await syncStudy(alice, { answers: [answer(3, -12), answer(3, -2)], progress: [{ item: "lesson:rule-liaison", score: 90, at: at(-1) }] }, NOW);

    expect(statements.length).toBeGreaterThan(3);
    expect(statements.flatMap((statement) => statement.params).filter((param) => param instanceof Date)).toEqual([]);
  });
});
