import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/core/crypto";
import { coreUsers } from "@/core/db/schema";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, loggedText, mocksOf } from "@/dev/test-helpers";
import { zzzAccounts, zzzRedeemCodes } from "../../data/schema";
import { COOKIE, hoyolab } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("../../lib/codes", { spy: true });
vi.mock("@/core/notify", { spy: true });
vi.mock("@/core/status", { spy: true });

stubCoreEnv();

const { fetchActiveCodes } = mocksOf(await import("../../lib/codes"), "fetchActiveCodes");
const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { reportService } = mocksOf(await import("@/core/status"), "reportService");
const { recentRedeems, redeemCodeFor } = await import("../redeem");
const { autoRedeemAll } = await import("../auto-redeem");
const accounts = await import("../accounts");

const getDb = setupTestDb();
let me: string;
let other: string;
const REDEEM_COOKIE = `${COOKIE}; cookie_token_v2=ct_secret`;
const SUCCESS = { ok: true, message: "獎勵會寄到遊戲內信箱", retcode: 0, cookieInvalid: false };
const outcome = (retcode: number, cookieInvalid = false) => ({ ok: false, message: `代碼 ${retcode}`, retcode, cookieInvalid });
/** 測試不用真的等冷卻 */
const clock = () => {
  let now = 1_000_000;
  return { now: () => now, sleep: async (ms: number) => void (now += ms) };
};

async function insertAccount(userId: string, uid: string, cookie = REDEEM_COOKIE, autoRedeem = true) {
  const [row] = await getDb().insert(zzzAccounts).values({ userId, ltuid: "42", uid, region: "prod_gf_sg", nickname: "繩匠", cookieEncrypted: encryptSecret(cookie), autoRedeem }).returning();
  return row;
}
const tried = async () => (await getDb().select().from(zzzRedeemCodes)).map((row) => [row.code, row.result]).sort();

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  fetchActiveCodes.mockReset().mockResolvedValue([
    { code: "ZZZNEW", rewards: "Polychrome x60" },
    { code: "ZZZOLD", rewards: null },
  ]);
  notify.mockReset().mockResolvedValue(undefined);
  reportService.mockReset().mockResolvedValue(undefined);
  hoyolab.redeemCode.mockResolvedValue(SUCCESS);
});

describe("redeemCodeFor：手動兌換", () => {
  it("整理兌換碼後用這個帳號的 UID 與伺服器送出；別人的帳號 id 當作不存在", async () => {
    const account = await insertAccount(me, "1700000001");

    expect(await redeemCodeFor(other, account.id, "ZZZGIFT")).toEqual({ ok: false, error: "找不到這個帳號，請重新整理頁面" });
    expect(hoyolab.redeemCode).not.toHaveBeenCalled();
    expect(await redeemCodeFor(me, account.id, " zzz gift ")).toEqual({ ok: true, message: "獎勵會寄到遊戲內信箱" });
    expect(hoyolab.redeemCode).toHaveBeenCalledWith(REDEEM_COOKIE, "1700000001", "prod_gf_sg", "ZZZGIFT");
  });

  it("格式不對或 cookie 缺兌換要用的欄位_不送出", async () => {
    const plain = await insertAccount(me, "1700000001", COOKIE);

    expect(await redeemCodeFor(me, plain.id, "繩匠")).toMatchObject({ ok: false, error: expect.stringContaining("4–20") });
    expect(await redeemCodeFor(me, plain.id, "ZZZGIFT")).toMatchObject({ ok: false, error: expect.stringContaining("cookie_token_v2") });
    expect(hoyolab.redeemCode).not.toHaveBeenCalled();
  });

  it("兌換回報 cookie 失效_只回錯誤，不動帳號的失效標記；log 只記 retcode，不記兌換碼與 cookie", async () => {
    const log = captureErrorLog();
    const account = await insertAccount(me, "1700000001");
    hoyolab.redeemCode.mockResolvedValue({ ok: false, message: "HoYoLAB cookie 已失效", retcode: -1071, cookieInvalid: true });

    expect(await redeemCodeFor(me, account.id, "SECRETCODE1")).toEqual({ ok: false, error: "HoYoLAB cookie 已失效" });
    expect((await getDb().select().from(zzzAccounts))[0].cookieInvalid).toBe(false);
    expect(loggedText(log)).toContain("-1071");
    expect(loggedText(log)).not.toContain("SECRETCODE1");
    expect(loggedText(log)).not.toContain("ct_secret");
  });
});

describe("setAutoRedeem：自動兌換的開關", () => {
  it("打開前先確認 cookie 有兌換要用的鍵；關掉不用；別人的帳號 id 當作不存在", async () => {
    const plain = await insertAccount(me, "1700000001", COOKIE, false);
    const ready = await insertAccount(me, "1700000002", REDEEM_COOKIE, false);

    expect(await accounts.setAutoRedeem(me, plain.id, true)).toMatchObject({ ok: false, error: expect.stringContaining("cookie_token_v2") });
    expect(await accounts.setAutoRedeem(other, ready.id, true)).toEqual({ ok: false, error: "找不到這個帳號，請重新整理頁面" });
    expect(await accounts.setAutoRedeem(me, ready.id, true)).toEqual({ ok: true });
    expect(await accounts.setAutoRedeem(me, plain.id, false)).toEqual({ ok: true });
    expect((await accounts.listAccountViews(me)).map((view) => [view.uid, view.autoRedeem, view.canAutoRedeem])).toEqual([
      ["1700000001", false, false],
      ["1700000002", true, true],
    ]);
  });
});

describe("zzz:redeem：自動兌換社群整理的新兌換碼", () => {
  it("只處理打開自動兌換的帳號；試過的碼記下來（成功、已兌換、無效），明天不再送；成功時通知擁有者", async () => {
    const on = await insertAccount(me, "1700000001");
    await insertAccount(me, "1700000002", REDEEM_COOKIE, false);
    hoyolab.redeemCode.mockResolvedValueOnce(SUCCESS).mockResolvedValueOnce(outcome(-2017));

    expect(await autoRedeemAll(clock())).toBe("1 個帳號，兌換成功 1 個，已兌換過或無效 1 個");

    expect(hoyolab.redeemCode.mock.calls.map((call) => call[1])).toEqual(["1700000001", "1700000001"]);
    expect(await tried()).toEqual([
      ["ZZZNEW", "success"],
      ["ZZZOLD", "already"],
    ]);
    expect(notify).toHaveBeenCalledOnce();
    expect(notify.mock.calls[0][0]).toMatchObject({ recipients: [me], module: "zzz", kind: "redeem", url: `/zzz?account=${on.id}` });

    expect(await autoRedeemAll(clock())).toBe("1 個帳號都沒有新的兌換碼");
    expect(hoyolab.redeemCode).toHaveBeenCalledTimes(2);
  });

  it("還沒開放、太頻繁這類明天再試的不記；要求驗證時整批停下", async () => {
    await insertAccount(me, "1700000001");
    hoyolab.redeemCode.mockResolvedValueOnce(outcome(-2014)).mockResolvedValueOnce(outcome(10035));

    expect(await autoRedeemAll(clock())).toContain("HoYoLAB 要求驗證，今天先停");
    expect(await tried()).toEqual([]);
  });

  it("讀不到兌換碼清單_回報系統狀態，明天再試", async () => {
    await insertAccount(me, "1700000001");
    fetchActiveCodes.mockResolvedValue(null);

    expect(await autoRedeemAll(clock())).toBe("讀不到兌換碼清單，明天再試");
    expect(reportService).toHaveBeenCalledWith("zzz:codes", "讀不到兌換碼清單");
    expect(hoyolab.redeemCode).not.toHaveBeenCalled();
  });

  it("停用的人_不替他兌換", async () => {
    await insertAccount(me, "1700000001");
    await getDb().update(coreUsers).set({ disabledAt: new Date() }).where(eq(coreUsers.id, me));

    expect(await autoRedeemAll(clock())).toBe("沒有打開自動兌換的帳號");
  });
});

describe("recentRedeems：兌換碼那一塊列出自動兌換最近試過的碼", () => {
  it("新的在前；別人的帳號 id 當作不存在", async () => {
    const account = await insertAccount(me, "1700000001");
    await getDb()
      .insert(zzzRedeemCodes)
      .values([
        { accountId: account.id, code: "ZZZOLD", result: "expired", createdAt: new Date("2026-12-01T00:00:00Z") },
        { accountId: account.id, code: "ZZZNEW", result: "success", createdAt: new Date("2026-12-10T00:00:00Z") },
      ]);

    expect((await recentRedeems(me, account.id)).map((row) => [row.code, row.result])).toEqual([
      ["ZZZNEW", "success"],
      ["ZZZOLD", "expired"],
    ]);
    expect(await recentRedeems(other, account.id)).toEqual([]);
  });
});
