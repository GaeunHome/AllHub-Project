import { and, eq, like } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { insertTestUsers, logStatements, setupTestDb } from "@/dev/test-db";
import { koreanDays, koreanProgress } from "../../data/schema";
import { TOPIK_PAPERS, miniItems, miniQuestionIds, paperItems, type TopikItem } from "../../lib/topik";
import { answerItemId, bestItemId, typeItemId } from "../../lib/topik-rules";
import { latestAttempt, paperRecords } from "../topik-results";
import { cachedProgress, cachedTopikProgress } from "../cached";
import { syncStudy, type ProgressEntry } from "../sync";

const getDb = setupTestDb();

// 台北 12/3 上午 10 點
const NOW = new Date("2026-12-03T02:00:00Z");
const MINUTE = 60_000;
const at = (offsetMinutes: number) => new Date(NOW.getTime() + offsetMinutes * MINUTE).toISOString();

const PAPER = TOPIK_PAPERS[0];
const ITEMS = paperItems(PAPER);
const wrongOf = (item: TopikItem) => (item.answer % 4) + 1;

/** 一次交卷 每題一筆 choose 決定每題選第幾個 */
const attempt = (paper: string, items: readonly TopikItem[], minutes: number, choose: (item: TopikItem) => number): ProgressEntry[] => items.map((item) => ({ item: answerItemId(paper, item.id), score: choose(item), at: at(minutes) }));
const sync = (userId: string, progress: ProgressEntry[]) => syncStudy(userId, { answers: [], progress }, NOW);
const rowOf = async (userId: string, item: string) => (await getDb().select().from(koreanProgress).where(and(eq(koreanProgress.userId, userId), eq(koreanProgress.itemId, item))))[0];
const lessonsOf = async (userId: string) => (await getDb().select({ day: koreanDays.day, lessons: koreanDays.lessons }).from(koreanDays).where(eq(koreanDays.userId, userId))).map((row) => row.lessons);

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("TOPIK 題型練習（topik:<題型>）", () => {
  it("存最近一次的答對率：先 80 再 50 存 50、兩次，第一次練的時間留著", async () => {
    const item = typeItemId("listen-place");

    const result = await sync(alice, [
      { item, score: 80, at: at(-30) },
      { item, score: 50, at: at(-10) },
    ]);

    expect(result.progress).toEqual({ saved: 2, skipped: 0, rejected: 0 });
    const row = await rowOf(alice, item);
    expect(row).toMatchObject({ bestScore: 50, attempts: 2 });
    expect(row.completedAt?.toISOString()).toBe(at(-30));
  });

  it("不認得的題型丟掉", async () => {
    expect((await sync(alice, [{ item: "topik:listen-song", score: 80, at: at(-1) }])).progress).toEqual({ saved: 0, skipped: 0, rejected: 1 });
  });
});

describe("TOPIK 模擬考（每題一列加最高分兩列）", () => {
  it("全對交卷：每題存選了第幾個，最高分是聽力 100、閱讀 100，那天算有學", async () => {
    const result = await sync(alice, attempt(PAPER.id, ITEMS, -10, (item) => item.answer));

    expect(result.progress).toEqual({ saved: ITEMS.length, skipped: 0, rejected: 0 });
    expect(await rowOf(alice, answerItemId(PAPER.id, ITEMS[0].id))).toMatchObject({ bestScore: ITEMS[0].answer, attempts: 1 });
    expect(await rowOf(alice, bestItemId(PAPER.id, "listen"))).toMatchObject({ bestScore: 100, attempts: 1 });
    expect(await rowOf(alice, bestItemId(PAPER.id, "read"))).toMatchObject({ bestScore: 100, attempts: 1 });
    expect(await lessonsOf(alice)).toEqual([1]);
  });

  it("再考一次全錯：成績頁是最近一次（0 分、每題都是錯題），最高分留著 200 分那一次，考了 2 次", async () => {
    await sync(alice, attempt(PAPER.id, ITEMS, -30, (item) => item.answer));
    await sync(alice, attempt(PAPER.id, ITEMS, -10, wrongOf));

    const rows = await cachedTopikProgress(alice);
    const latest = latestAttempt(rows, PAPER.id)!;
    expect(latest.score).toMatchObject({ listen: 0, read: 0, total: 0, level: 0 });
    expect(latest.score.wrong).toHaveLength(ITEMS.length);
    expect(latest.at).toBe(at(-10));
    expect(paperRecords(rows).get(PAPER.id)).toEqual({ paper: PAPER.id, attempts: 2, latestAt: at(-10), best: { listen: 100, read: 100, total: 200, level: 2 } });
    expect(await lessonsOf(alice)).toEqual([2]);
  });

  it("聽力全對、閱讀都沒答（100 分 1 級）之後再考閱讀全對、聽力全錯（也是 100 分）：一樣高時最高分留先考的那一次", async () => {
    await sync(alice, attempt(PAPER.id, ITEMS, -30, (item) => (item.section === "listen" ? item.answer : 0)));
    await sync(alice, attempt(PAPER.id, ITEMS, -10, (item) => (item.section === "read" ? item.answer : wrongOf(item))));

    const record = paperRecords(await cachedTopikProgress(alice)).get(PAPER.id)!;
    expect(record.best).toEqual({ listen: 100, read: 0, total: 100, level: 1 });
    expect(latestAttempt(await cachedTopikProgress(alice), PAPER.id)!.score).toMatchObject({ listen: 0, read: 100 });
  });

  it("重送同一份只算一次：次數與那天學了幾次不變", async () => {
    const batch = attempt(PAPER.id, ITEMS, -10, (item) => item.answer);
    await sync(alice, batch);

    const again = await sync(alice, batch);

    expect(again.progress).toEqual({ saved: 0, skipped: ITEMS.length, rejected: 0 });
    expect(await rowOf(alice, bestItemId(PAPER.id, "listen"))).toMatchObject({ attempts: 1 });
    expect(await rowOf(alice, answerItemId(PAPER.id, ITEMS[0].id))).toMatchObject({ attempts: 1 });
    expect(await lessonsOf(alice)).toEqual([1]);
  });

  it("另一台裝置晚送的較早一次不蓋掉最近一次的作答", async () => {
    await sync(alice, attempt(PAPER.id, ITEMS, -10, wrongOf));

    const late = await sync(alice, attempt(PAPER.id, ITEMS, -30, (item) => item.answer));

    expect(late.progress.saved).toBe(0);
    expect(latestAttempt(await cachedTopikProgress(alice), PAPER.id)!.score.total).toBe(0);
  });

  it("少一題、選項超出 0–4 的那一份整份不收；瀏覽器送來的最高分列也不收", async () => {
    const missing = attempt(PAPER.id, ITEMS.slice(1), -10, (item) => item.answer);
    const outOfRange = attempt(PAPER.id, ITEMS, -9, (item) => (item === ITEMS[0] ? 5 : item.answer));
    const forged = { item: bestItemId(PAPER.id, "listen"), score: 100, at: at(-8) };

    const result = await sync(alice, [...missing, ...outOfRange, forged]);

    expect(result.progress).toEqual({ saved: 0, skipped: 0, rejected: missing.length + outOfRange.length + 1 });
    expect(await getDb().select().from(koreanProgress)).toEqual([]);
  });

  it("迷你模擬考：聽力 10 題、閱讀 10 題各 10 分，聽力答對 3 題、閱讀答對 7 題是 30 + 70 = 100 分，換一台裝置讀回同一份", async () => {
    const items = miniItems(miniQuestionIds(42)!);
    const right = new Set([...items.filter((item) => item.section === "listen").slice(0, 3), ...items.filter((item) => item.section === "read").slice(0, 7)]);

    await sync(alice, attempt("mini", items, -10, (item) => (right.has(item) ? item.answer : 0)));

    const latest = latestAttempt(await cachedTopikProgress(alice))!;
    expect(latest.paper).toBe("mini");
    expect(latest.items.map((item) => item.id)).toEqual(items.map((item) => item.id));
    expect(latest.score).toMatchObject({ listen: 30, read: 70, total: 100, level: 1 });
  });

  it("下一次迷你模擬考抽到不同的題目：成績頁只看最近一次的 20 題", async () => {
    const first = miniItems(miniQuestionIds(1)!);
    const second = miniItems(miniQuestionIds(2)!);
    await sync(alice, attempt("mini", first, -30, (item) => item.answer));
    await sync(alice, attempt("mini", second, -10, () => 0));

    const latest = latestAttempt(await cachedTopikProgress(alice), "mini")!;
    expect(latest.items.map((item) => item.id)).toEqual(second.map((item) => item.id));
    expect(latest.score.total).toBe(0);
  });

  it("擁有權：A 交卷只寫到 A 自己的列，B 的成績不變，A 讀不到 B 的成績", async () => {
    await sync(bob, attempt(PAPER.id, ITEMS, -30, (item) => item.answer));
    const bobBefore = await getDb().select().from(koreanProgress).where(eq(koreanProgress.userId, bob));

    await sync(alice, attempt(PAPER.id, ITEMS, -10, wrongOf));

    expect(await getDb().select().from(koreanProgress).where(eq(koreanProgress.userId, bob))).toEqual(bobBefore);
    expect(latestAttempt(await cachedTopikProgress(alice))!.score.total).toBe(0);
    expect(latestAttempt(await cachedTopikProgress(bob))!.score.total).toBe(200);
  });

  it("課程地圖讀的進度不含 TOPIK 的列，TOPIK 的頁面只讀 topik: 開頭的", async () => {
    await sync(alice, [...attempt(PAPER.id, ITEMS, -10, (item) => item.answer), { item: "lesson:rule-liaison", score: 90, at: at(-5) }]);

    expect((await cachedProgress(alice)).map((row) => row.item)).toEqual(["lesson:rule-liaison"]);
    expect((await cachedTopikProgress(alice)).every((row) => row.item.startsWith("topik:"))).toBe(true);
    expect(await getDb().select().from(koreanProgress).where(and(eq(koreanProgress.userId, alice), like(koreanProgress.itemId, "topik:%")))).toHaveLength(ITEMS.length + 2);
  });

  it("SQL 裡的時間都是 ISO 字串：正式環境的 postgres-js 不轉 Date 物件", async () => {
    await sync(alice, attempt(PAPER.id, ITEMS, -30, (item) => item.answer));
    const statements = logStatements(getDb());

    await sync(alice, attempt(PAPER.id, ITEMS, -10, wrongOf));

    expect(statements.flatMap((statement) => statement.params).filter((param) => param instanceof Date)).toEqual([]);
  });
});
