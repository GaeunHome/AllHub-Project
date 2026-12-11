import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { koreanDays, koreanProgress } from "../../data/schema";
import { mockItemId, writingItemId, writingLengthItemId } from "../../lib/writing-rules";
import { syncStudy, type ProgressEntry } from "../sync";

const getDb = setupTestDb();

// 台北 12/11 上午 10 點
const NOW = new Date("2026-12-11T02:00:00Z");
const MINUTE = 60_000;
const at = (offsetMinutes: number) => new Date(NOW.getTime() + offsetMinutes * MINUTE).toISOString();

const sync = (userId: string, progress: ProgressEntry[]) => syncStudy(userId, { answers: [], progress }, NOW);
const rowOf = async (userId: string, item: string) => (await getDb().select().from(koreanProgress).where(and(eq(koreanProgress.userId, userId), eq(koreanProgress.itemId, item))))[0];
const lessonsOf = async (userId: string) => (await getDb().select({ lessons: koreanDays.lessons }).from(koreanDays).where(eq(koreanDays.userId, userId))).map((row) => row.lessons);

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("寫作的自評（write:<題目>）", () => {
  it("照跟讀的做法存最近一次的自評：先很好再要再練存 0、兩次，第一次寫的時間留著；寫一題那天算有學", async () => {
    const item = writingItemId("w53-001");

    const result = await sync(alice, [
      { item, score: 100, at: at(-30) },
      { item, score: 0, at: at(-10) },
    ]);

    expect(result.progress).toEqual({ saved: 2, skipped: 0, rejected: 0 });
    const row = await rowOf(alice, item);
    expect(row).toMatchObject({ bestScore: 0, attempts: 2 });
    expect(row.completedAt?.toISOString()).toBe(at(-30));
    expect(await lessonsOf(alice)).toEqual([2]);
  });

  it("自評只有要再練、差不多、很好三種（0、50、100），其他分數丟掉", async () => {
    expect((await sync(alice, [{ item: writingItemId("w51-001"), score: 70, at: at(-1) }])).progress).toEqual({ saved: 0, skipped: 0, rejected: 1 });
    expect((await sync(alice, [{ item: writingItemId("w51-001"), score: 50, at: at(-1) }])).progress).toEqual({ saved: 1, skipped: 0, rejected: 0 });
  });

  it("不在題庫裡的題目丟掉", async () => {
    expect((await sync(alice, [{ item: writingItemId("w53-999"), score: 50, at: at(-1) }])).progress).toEqual({ saved: 0, skipped: 0, rejected: 1 });
  });

  it("重送同一筆（時間不晚於已經存的）不再算", async () => {
    const entry = { item: writingItemId("w54-001"), score: 50, at: at(-5) };
    await sync(alice, [entry]);

    expect((await sync(alice, [entry])).progress).toEqual({ saved: 0, skipped: 1, rejected: 0 });
    expect(await rowOf(alice, entry.item)).toMatchObject({ attempts: 1 });
  });

  it("寫進的是登入者自己的列：bob 送的不會動到 alice 的自評", async () => {
    const item = writingItemId("w52-001");
    await sync(alice, [{ item, score: 100, at: at(-10) }]);
    await sync(bob, [{ item, score: 0, at: at(-5) }]);

    expect(await rowOf(alice, item)).toMatchObject({ bestScore: 100, attempts: 1 });
    expect(await rowOf(bob, item)).toMatchObject({ bestScore: 0, attempts: 1 });
  });
});

describe("寫作的字數（write:<題目>:len 與模擬寫作 write:mock:<題目>）", () => {
  it("字數除以 10 存最近一次，不算那天上了一課", async () => {
    const item = writingLengthItemId("w53-002");

    await sync(alice, [
      { item, score: 27, at: at(-30) },
      { item, score: 21, at: at(-10) },
    ]);

    expect(await rowOf(alice, item)).toMatchObject({ bestScore: 21, attempts: 2 });
    expect(await lessonsOf(alice)).toEqual([]);
  });

  it("模擬寫作 53 與 54 各一列，同一次交卷的時間一樣；字數不算上課，自評照樣算", async () => {
    await sync(alice, [
      { item: mockItemId("w53-001"), score: 27, at: at(-1) },
      { item: mockItemId("w54-002"), score: 51, at: at(-1) },
      { item: writingItemId("w53-001"), score: 50, at: at(0) },
      { item: writingItemId("w54-002"), score: 50, at: at(0) },
    ]);

    expect(await rowOf(alice, mockItemId("w53-001"))).toMatchObject({ bestScore: 27 });
    expect(await rowOf(alice, mockItemId("w54-002"))).toMatchObject({ bestScore: 51 });
    expect(await lessonsOf(alice)).toEqual([2]);
  });

  it("51、52 題沒有字數，送來的字數與模擬寫作丟掉", async () => {
    const result = await sync(alice, [
      { item: writingLengthItemId("w51-001"), score: 5, at: at(-1) },
      { item: mockItemId("w52-001"), score: 5, at: at(-1) },
    ]);

    expect(result.progress).toEqual({ saved: 0, skipped: 0, rejected: 2 });
  });
});
