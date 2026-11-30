import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUser, insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog } from "@/dev/test-helpers";
import { coreCronStatus, coreNotifications, coreUsers } from "../db/schema";
import { EVERY_HOUR } from "../module";

stubCoreEnv();
vi.mock("../status", { spy: true });

const status = await import("../status");
const { alertCronProblems } = await import("../cron-alerts");

const getDb = setupTestDb();
const NOW = new Date("2026-11-05T18:20:00Z");
const PLANS = {
  "starrail:checkin": { label: "每日簽到", hours: [16] },
  "starrail:stamina": { label: "開拓力與每日提醒", hours: EVERY_HOUR },
  "demo:manual": { label: "只能手動跑", hours: [] },
};

let owners: string[];

async function recordRun(task: string, lastRunAt: Date, ok = true) {
  await getDb().insert(coreCronStatus).values({ task, lastRunAt, durationMs: 1000, ok, summary: ok ? "完成" : "失敗：TypeError" });
}

async function sent() {
  return getDb().select({ userId: coreNotifications.userId, module: coreNotifications.module, kind: coreNotifications.kind, title: coreNotifications.title, body: coreNotifications.body, url: coreNotifications.url }).from(coreNotifications);
}

beforeEach(async () => {
  const [alice] = await insertTestUsers(getDb());
  const carol = await insertTestUser(getDb(), "carol", { role: "owner" });
  const dave = await insertTestUser(getDb(), "dave", { role: "owner" });
  await getDb().update(coreUsers).set({ disabledAt: new Date("2026-11-01T00:00:00Z") }).where(eq(coreUsers.id, dave));
  owners = [alice, carol].toSorted();
});

describe("排程失敗時通知站長", () => {
  it("寄給所有沒停用的站長（成員與停用的站長不寄），歸在系統狀態、連到系統狀態頁，內文只有錯誤種類", async () => {
    await alertCronProblems({ task: "starrail:checkin", failure: "失敗：TypeError", plans: PLANS, now: NOW });

    const rows = await sent();
    expect(rows.map((row) => row.userId).toSorted()).toEqual(owners);
    expect(rows[0]).toMatchObject({ module: "system", kind: "cron-failed", title: "每日簽到 排程失敗", body: "失敗：TypeError，詳情在伺服器 log", url: "/admin/status" });
  });

  it("同一個排程一天最多一則：同一天再失敗不再寄，隔天（台北日期）才再寄", async () => {
    const again = (now: Date) => alertCronProblems({ task: "starrail:stamina", failure: "失敗：TypeError", plans: PLANS, now });

    await again(NOW);
    await again(new Date("2026-11-05T19:20:00Z"));
    expect(await sent()).toHaveLength(2);

    // NOW 是台北 11/6 凌晨 這裡是台北 11/7 凌晨
    await again(new Date("2026-11-06T17:20:00Z"));
    expect(await sent()).toHaveLength(4);
  });
});

describe("太久沒跑的排程：每個排程跑完時順便檢查其他排程", () => {
  it("每天一次的排程超過 26 小時沒跑_通知站長，寫出多久沒跑", async () => {
    await recordRun("starrail:checkin", new Date("2026-11-04T16:10:00Z"));

    await alertCronProblems({ task: "starrail:stamina", failure: null, plans: PLANS, now: NOW });

    const rows = await sent();
    expect(rows.map((row) => row.userId).toSorted()).toEqual(owners);
    expect(rows[0]).toMatchObject({ module: "system", kind: "cron-stale", title: "每日簽到 太久沒跑了", body: "已經 26 小時沒有執行，平常每天一次", url: "/admin/status" });
  });

  it("還在寬限內、還沒有紀錄、只能手動跑、已經拿掉的排程都不寄", async () => {
    await recordRun("starrail:checkin", new Date("2026-11-04T16:30:00Z"));
    await recordRun("demo:manual", new Date("2026-01-01T00:00:00Z"));
    await recordRun("demo:removed", new Date("2026-01-01T00:00:00Z"));

    await alertCronProblems({ task: "starrail:stamina", failure: null, plans: PLANS, now: NOW });

    expect(await sent()).toEqual([]);
  });

  it("剛跑完的排程自己不算太久沒跑（紀錄寫不進去、還是舊的時也一樣）", async () => {
    await recordRun("starrail:checkin", new Date("2026-11-01T16:10:00Z"));

    await alertCronProblems({ task: "starrail:checkin", failure: null, plans: PLANS, now: NOW });

    expect(await sent()).toEqual([]);
  });

  it("太久沒跑每天最多一則，失敗與太久沒跑同一天也只寄一則", async () => {
    await recordRun("starrail:checkin", new Date("2026-11-04T16:10:00Z"));

    await alertCronProblems({ task: "starrail:stamina", failure: null, plans: PLANS, now: NOW });
    await alertCronProblems({ task: "starrail:stamina", failure: null, plans: PLANS, now: new Date("2026-11-05T19:00:00Z") });
    await alertCronProblems({ task: "starrail:checkin", failure: "失敗：TypeError", plans: PLANS, now: new Date("2026-11-05T19:30:00Z") });

    expect((await sent()).map((row) => row.kind)).toEqual(["cron-stale", "cron-stale"]);
  });

  it("檢查出錯不影響排程：不丟錯，只記 log", async () => {
    const log = captureErrorLog();
    vi.mocked(status.listCronStatus).mockRejectedValueOnce(Object.assign(new Error("connection refused"), { name: "PostgresError" }));

    await expect(alertCronProblems({ task: "starrail:stamina", failure: null, plans: PLANS, now: NOW })).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});
