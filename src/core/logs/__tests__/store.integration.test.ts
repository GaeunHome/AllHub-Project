import { describe, expect, it } from "vitest";
import { setupTestDb } from "@/dev/test-db";
import { coreLogs } from "../../db/schema";
import { cleanupLogs, countRecentLogs, listLogs, writeLog } from "../store";

const getDb = setupTestDb();
const NOW = new Date("2026-12-16T02:10:00Z");
const rows = () => getDb().select().from(coreLogs).orderBy(coreLogs.id);
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

const NOTE_FAILED = { level: "error", scope: "zzz", message: "讀取即時便箋失敗 12 retcode -100" } as const;

describe("writeLog：同一小時同一則合併成一列算次數", () => {
  it("同一小時寫兩次_一列、次數 2、最後一次的時間更新、第一次的時間不變", async () => {
    await writeLog(NOTE_FAILED, NOW);
    await writeLog(NOTE_FAILED, minutes(30));

    expect(await rows()).toEqual([expect.objectContaining({ ...NOTE_FAILED, count: 2, firstAt: NOW, lastAt: minutes(30) })]);
  });

  it("下一個小時、不同等級、不同模組或不同訊息_各自一列", async () => {
    await writeLog(NOTE_FAILED, NOW);
    await writeLog(NOTE_FAILED, minutes(60));
    await writeLog({ ...NOTE_FAILED, level: "warn" }, NOW);
    await writeLog({ ...NOTE_FAILED, scope: "starrail" }, NOW);
    await writeLog({ ...NOTE_FAILED, message: "讀取即時便箋失敗 13 retcode -100" }, NOW);

    expect((await rows()).map((row) => row.count)).toEqual([1, 1, 1, 1, 1]);
  });
});

describe("cleanupLogs：只留 3 天（站長的決定）", () => {
  it("最後一次超過 3 天的刪掉；同一列 3 天前開始、最近還在發生的留著", async () => {
    const old = new Date(NOW.getTime() - 3 * 86_400_000 - 60_000);
    const recent = new Date(NOW.getTime() - 3 * 86_400_000 + 60_000);
    await writeLog({ ...NOTE_FAILED, message: "超過 3 天" }, old);
    await writeLog({ ...NOTE_FAILED, message: "剛好不到 3 天" }, recent);

    expect(await cleanupLogs(NOW)).toBe("刪除 1 筆超過 3 天的錯誤與警告紀錄");
    expect((await rows()).map((row) => row.message)).toEqual(["剛好不到 3 天"]);
  });
});

describe("listLogs 與 countRecentLogs：站長的紀錄頁與系統狀態頁", () => {
  it("新的在前，可以依模組與等級篩選；系統狀態頁數最近 3 天各幾列", async () => {
    await writeLog(NOTE_FAILED, NOW);
    await writeLog({ level: "warn", scope: "weather", message: "天氣預報少了欄位 records.location" }, minutes(5));
    await writeLog({ level: "error", scope: "weather", message: "讀不到天氣預報 503 HttpStatusError" }, minutes(10));

    expect((await listLogs({})).map((row) => row.message)).toEqual(["讀不到天氣預報 503 HttpStatusError", "天氣預報少了欄位 records.location", NOTE_FAILED.message]);
    expect((await listLogs({ scope: "weather", level: "error" })).map((row) => row.message)).toEqual(["讀不到天氣預報 503 HttpStatusError"]);
    expect(await countRecentLogs(minutes(10))).toEqual({ error: 2, warn: 1 });
  });
});
