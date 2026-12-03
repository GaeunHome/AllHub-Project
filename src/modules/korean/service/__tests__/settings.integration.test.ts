import { eq } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { tagged } from "@/dev/test-helpers";
import { koreanSettings } from "../../data/schema";
import { cachedSummary } from "../cached";
import { setDailyNew } from "../settings";

const getDb = setupTestDb();

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("每日新單字", () => {
  it("還沒設定過是 10 個（站長的決定），改成 5 之後讀到 5", async () => {
    expect((await cachedSummary(alice)).dailyNew).toBe(10);

    await setDailyNew(alice, "5");

    expect((await cachedSummary(alice)).dailyNew).toBe(5);
  });

  it("只能選 5、10、15，其他的不寫入", async () => {
    await expect(setDailyNew(alice, "7")).rejects.toThrow("每日新單字只能選 5、10、15 個");
    await expect(setDailyNew(alice, "")).rejects.toThrow();

    expect(await getDb().select().from(koreanSettings)).toEqual([]);
  });

  it("只改登入者自己的列，別人的設定不變（IDOR）", async () => {
    await setDailyNew(bob, "15");

    await setDailyNew(alice, "5");

    const [bobRow] = await getDb().select().from(koreanSettings).where(eq(koreanSettings.userId, bob));
    expect(bobRow.dailyNew).toBe(15);
    expect((await cachedSummary(bob)).dailyNew).toBe(15);
  });
});

describe("韓文學習的快取", () => {
  it("每人一份（使用者 id 是參數），標卡片、每天的量與設定，效期是 db", async () => {
    await cachedSummary(alice);

    expect([...new Set(tagged())].sort()).toEqual(["korean:cards", "korean:days", "korean:settings"]);
    expect(vi.mocked(cacheLife)).toHaveBeenCalledWith("db");
  });
});
