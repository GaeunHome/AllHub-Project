import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/core/crypto";
import { coreModuleDenials, coreUsers } from "@/core/db/schema";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { expiredTags, mocksOf } from "@/dev/test-helpers";
import { loginCookie } from "../../lib/cookie";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok, zzzNote } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("@/core/notify", { spy: true });
vi.mock("@/core/status", { spy: true });

stubCoreEnv();

const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { reportService } = mocksOf(await import("@/core/status"), "reportService");
const { checkBatteryAll } = await import("../battery");
const accounts = await import("../accounts");

const getDb = setupTestDb();
let me: string;
let other: string;
const NOW = new Date("2026-12-14T04:30:00Z");
const EXPIRED = { ok: false, retcode: -100, message: "cookie 已失效", cookieInvalid: true };

async function insertAccount(userId: string, uid: string, cookie = COOKIE, extra: Partial<typeof zzzAccounts.$inferInsert> = {}) {
  const [row] = await getDb()
    .insert(zzzAccounts)
    .values({ userId, ltuid: uid.slice(-2), uid, region: "prod_gf_sg", nickname: `繩匠 ${uid.slice(-1)}`, cookieEncrypted: encryptSecret(cookie), ...extra })
    .returning();
  return row;
}
const row = async (id: number) => (await getDb().select().from(zzzAccounts).where(eq(zzzAccounts.id, id)))[0];

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  notify.mockReset().mockResolvedValue(undefined);
  reportService.mockReset().mockResolvedValue(undefined);
  hoyolab.fetchNote.mockResolvedValue(ok(zzzNote({ battery: 200 })));
});

describe("zzz:battery：電量快滿的提醒", () => {
  it("下一次排程前會到門檻（預設上限減 20）_寄給帳號的擁有者一次，連到那個帳號", async () => {
    const account = await insertAccount(me, "1700000001");

    await checkBatteryAll(NOW);
    await checkBatteryAll(NOW);

    expect(notify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ recipients: [me], module: "zzz", kind: "battery", url: `/zzz?account=${account.id}` }));
    expect(String(notify.mock.calls[0][0].body)).toContain("200/240");
    expect((await row(account.id)).lastBatteryAlertAt).toEqual(NOW);
  });

  it("用掉電量、下一次排程前到不了門檻_重設；之後再快滿會再提醒", async () => {
    const account = await insertAccount(me, "1700000001");
    await checkBatteryAll(NOW);
    hoyolab.fetchNote.mockResolvedValue(ok(zzzNote({ battery: 60 })));
    await checkBatteryAll(NOW);
    expect((await row(account.id)).lastBatteryAlertAt).toBeNull();

    hoyolab.fetchNote.mockResolvedValue(ok(zzzNote({ battery: 210 })));
    await checkBatteryAll(NOW);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("自訂門檻照用；設門檻時重設這一輪的提醒狀態；別人的帳號 id 當作不存在", async () => {
    const account = await insertAccount(me, "1700000001", COOKIE, { lastBatteryAlertAt: NOW });

    expect(await accounts.setBatteryThreshold(other, account.id, 100)).toBe(false);
    expect(await row(account.id)).toMatchObject({ batteryAlertThreshold: null, lastBatteryAlertAt: NOW });
    expect(await accounts.setBatteryThreshold(me, account.id, 241)).toBe(true);
    expect(await row(account.id)).toMatchObject({ batteryAlertThreshold: 241, lastBatteryAlertAt: null });

    await checkBatteryAll(NOW);
    expect(notify).not.toHaveBeenCalled();
  });

  it("讀不到電量上限、帳號設了門檻_照樣提醒，上限寫「—」不寫 null", async () => {
    await insertAccount(me, "1700000001", COOKIE, { batteryAlertThreshold: 150 });
    hoyolab.fetchNote.mockResolvedValue(ok(zzzNote({ battery: 200, batteryMax: null })));

    await checkBatteryAll(NOW);

    const body = String(notify.mock.calls[0][0].body);
    expect(body).toContain("電量 200/—（門檻 150）");
    expect(body).not.toContain("null");
  });

  it("寄不出去_退回這一輪的認領，下一次排程再寄", async () => {
    const account = await insertAccount(me, "1700000001");
    notify.mockRejectedValueOnce(new Error("db down"));

    await checkBatteryAll(NOW);
    expect((await row(account.id)).lastBatteryAlertAt).toBeNull();
    await checkBatteryAll(NOW);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("停用的人與被關掉絕區零的人_不用他的 cookie 查便箋（凍結）", async () => {
    await insertAccount(me, "1700000001");
    await insertAccount(other, "1700000002");
    await getDb().update(coreUsers).set({ disabledAt: NOW }).where(eq(coreUsers.id, me));
    await getDb().insert(coreModuleDenials).values({ userId: other, moduleId: "zzz" });

    expect(await checkBatteryAll(NOW)).toBe("沒有連結的帳號");
    expect(hoyolab.fetchNote).not.toHaveBeenCalled();
  });

  it("cookie 失效（沒有 stoken）_標記失效，系統狀態不算服務有問題；讀得到時回報正常", async () => {
    const bad = await insertAccount(me, "1700000001");
    hoyolab.fetchNote.mockResolvedValueOnce(EXPIRED);
    await checkBatteryAll(NOW);
    expect((await row(bad.id)).cookieInvalid).toBe(true);
    expect(reportService).not.toHaveBeenCalled();
    expect(expiredTags()).toEqual(["zzz:accounts"]);

    await checkBatteryAll(NOW);
    expect(reportService).toHaveBeenCalledWith("zzz:note", null);
    expect((await row(bad.id)).cookieInvalid).toBe(false);
  });

  it("登入過期而且有 stoken_換新後再讀一次，不標失效", async () => {
    const account = await insertAccount(me, "1700000001", loginCookie({ aid: "42", mid: "mid_x", stoken: "v2_stoken", ltoken: "v2_old", cookieToken: "v2_ct" }));
    hoyolab.fetchNote.mockResolvedValueOnce(EXPIRED).mockResolvedValueOnce(ok(zzzNote()));
    hoyolab.tokensFromStoken.mockResolvedValue({ ok: true, ltoken: "v2_new", cookieToken: "v2_new_ct" });

    await checkBatteryAll(NOW);

    expect(hoyolab.fetchNote).toHaveBeenLastCalledWith(expect.stringContaining("ltoken_v2=v2_new"), "1700000001", "prod_gf_sg");
    expect((await row(account.id)).cookieInvalid).toBe(false);
  });

  it("HoYoLAB 出錯（不是 cookie 的問題）_回報系統狀態；摘要只有數量，不寫暱稱與電量", async () => {
    await insertAccount(me, "1700000001");
    hoyolab.fetchNote.mockResolvedValue({ ok: false, retcode: 10101, message: "今天的查詢次數已達上限", cookieInvalid: false });

    const summary = await checkBatteryAll(NOW);

    expect(reportService).toHaveBeenCalledWith("zzz:note", "今天的查詢次數已達上限");
    expect(summary).toBe("查詢 1 個帳號，1 個失敗");
    expect(summary).not.toContain("繩匠");
  });
});
