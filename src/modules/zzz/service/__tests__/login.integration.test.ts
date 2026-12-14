import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { decryptSecret } from "@/core/crypto";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, expiredTags, loggedText, mocksOf } from "@/dev/test-helpers";
import { loginCookie } from "../../lib/cookie";
import { aigisHeader } from "../../lib/passport";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok, role, zzzIndex } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("@/core/notify", { spy: true });

stubCoreEnv();

const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { linkAccount } = await import("../link");
const { loginAccount } = await import("../login");
const { readWithRefresh, refreshOwnCookie } = await import("../refresh");
const { noteFor } = await import("../page-reads");
const { getNote } = await import("../battery");
const { checkin } = await import("../checkin");

const getDb = setupTestDb();
let me: string;
let other: string;

const PASSWORD = "Sup3r-secret-pw";
const FIELDS = { account: "me@example.com", password: PASSWORD, deviceId: "abcdefghij123456" };
const VERIFY = JSON.stringify({ risk_ticket: "rt-1", verify_str: JSON.stringify({ ticket: "ticket-1", verify_type: "email" }) });
const LOGGED_IN = loginCookie({ aid: "42", mid: "mid_x", stoken: "v2_stoken", ltoken: "v2_old_lt", cookieToken: "v2_old_ct" });
const EXPIRED = { ok: false, retcode: -100, message: "cookie 已失效", cookieInvalid: true };
const OFFLINE = { ok: false, retcode: null, message: "連不上 HoYoLAB（逾時或網路錯誤），請稍後再試", cookieInvalid: false };
const NOW = new Date("2026-12-14T04:00:00Z");
const storedCookies = async () => (await getDb().select().from(zzzAccounts)).map((row) => decryptSecret(row.cookieEncrypted));
const accountRow = async (uid = "1700000001") => (await getDb().select().from(zzzAccounts).where(eq(zzzAccounts.uid, uid)))[0];

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  notify.mockReset().mockResolvedValue(undefined);
  hoyolab.fetchGameRoles.mockResolvedValue(ok([role()]));
  hoyolab.tokensFromStoken.mockResolvedValue({ ok: true, ltoken: "v2_new_lt", cookieToken: "v2_new_ct" });
});

// 使用者要的 跟星穹鐵道一樣用帳號密碼登入 拿到 stoken 之後自動換新
describe("loginAccount：用 HoYoverse 帳號密碼連結絕區零", () => {
  it("要 email 驗證：先回 email 這一步；帶驗證碼再送一次，驗證後登入、換出 cookie、連結帳號，存的 cookie 有 stoken", async () => {
    hoyolab.appLogin.mockResolvedValueOnce({ kind: "email", verify: VERIFY }).mockResolvedValueOnce({ kind: "ok", stoken: "v2_stoken", mid: "mid_x", aid: "42" });
    hoyolab.verifyEmailCode.mockResolvedValue({ ok: true });

    expect(await loginAccount(me, FIELDS)).toEqual({ step: "email", verify: VERIFY });
    const linked = await loginAccount(me, { ...FIELDS, verify: VERIFY, code: "123456" });

    expect(hoyolab.verifyEmailCode).toHaveBeenCalledExactlyOnceWith("ticket-1", "123456");
    expect(hoyolab.appLogin).toHaveBeenLastCalledWith({ ...FIELDS, verify: VERIFY });
    expect(linked).toMatchObject({ ok: true, accountId: (await accountRow()).id });
    expect(await storedCookies()).toEqual([loginCookie({ aid: "42", mid: "mid_x", stoken: "v2_stoken", ltoken: "v2_new_lt", cookieToken: "v2_new_ct" })]);
  });

  it("要圖形驗證：回 captcha 的參數；解完把結果送回來，組成 x-rpc-aigis 再登入", async () => {
    const captcha = { sessionId: "session-1", captchaId: "captcha-1", riskType: "slide" };
    const solved = { captcha_id: "captcha-1", lot_number: "lot", pass_token: "pass", gen_time: "1700000000", captcha_output: "out" };
    hoyolab.appLogin.mockResolvedValueOnce({ kind: "captcha", captcha }).mockResolvedValueOnce({ kind: "ok", stoken: "v2_stoken", mid: "mid_x", aid: "42" });

    expect(await loginAccount(me, FIELDS)).toEqual({ step: "captcha", captcha });
    await loginAccount(me, { ...FIELDS, aigis: JSON.stringify({ sessionId: "session-1", ...solved }) });

    expect(hoyolab.appLogin).toHaveBeenLastCalledWith({ ...FIELDS, aigis: aigisHeader("session-1", solved) });
  });

  it("好幾個伺服器都有角色：先回角色清單與換到的 cookie（含 stoken），讓使用者選，還不寫入", async () => {
    hoyolab.fetchGameRoles.mockResolvedValue(ok([role(), role({ uid: "1000000002", region: "prod_gf_us" })]));
    hoyolab.appLogin.mockResolvedValue({ kind: "ok", stoken: "v2_stoken", mid: "mid_x", aid: "42" });

    expect(await loginAccount(me, FIELDS)).toMatchObject({ step: "roles", cookie: expect.stringContaining("stoken=v2_stoken") });
    expect(await getDb().select().from(zzzAccounts)).toEqual([]);
  });

  it.each([
    ["沒填帳號", { account: " " }],
    ["沒填密碼", { password: "" }],
    ["device id 格式不對", { deviceId: "../../etc" }],
    ["驗證碼不是數字", { verify: VERIFY, code: "12ab" }],
  ])("%s：直接擋下，不呼叫 HoYoverse", async (_name, overrides) => {
    expect(await loginAccount(me, { ...FIELDS, ...overrides })).toMatchObject({ ok: false });
    expect(hoyolab.appLogin).not.toHaveBeenCalled();
    expect(hoyolab.verifyEmailCode).not.toHaveBeenCalled();
  });

  it("每人每小時最多 5 次：每一次送到 HoYoverse 的登入或 email 驗證都算，別人不受影響", async () => {
    hoyolab.appLogin.mockResolvedValue({ kind: "error", retcode: -3208, message: "帳號或密碼錯誤" });

    for (let i = 0; i < 5; i += 1) await loginAccount(me, FIELDS, NOW);
    const blocked = await loginAccount(me, FIELDS, NOW);
    const blockedVerify = await loginAccount(me, { ...FIELDS, verify: VERIFY, code: "123456" }, NOW);

    expect(blocked).toMatchObject({ ok: false, error: expect.stringContaining("太多次") });
    expect(blockedVerify).toMatchObject({ ok: false, error: expect.stringContaining("太多次") });
    expect(hoyolab.appLogin).toHaveBeenCalledTimes(5);
    expect(hoyolab.verifyEmailCode).not.toHaveBeenCalled();
    await loginAccount(other, FIELDS, NOW);
    expect(hoyolab.appLogin).toHaveBeenCalledTimes(6);
  });

  it("一小時後重新算", async () => {
    hoyolab.appLogin.mockResolvedValue({ kind: "error", retcode: -3208, message: "帳號或密碼錯誤" });

    for (let i = 0; i < 6; i += 1) await loginAccount(me, FIELDS, NOW);
    await loginAccount(me, FIELDS, new Date(NOW.getTime() + 61 * 60_000));

    expect(hoyolab.appLogin).toHaveBeenCalledTimes(6);
  });

  it("用完 5 次後自己填的圖形驗證結果（aigis）不能略過計數：帳號密碼不再送到 HoYoverse", async () => {
    hoyolab.appLogin.mockResolvedValue({ kind: "error", retcode: -3208, message: "帳號或密碼錯誤" });
    const forged = JSON.stringify({ sessionId: "forged", captcha_id: "a", lot_number: "b", pass_token: "c", gen_time: "d", captcha_output: "e" });

    for (let i = 0; i < 5; i += 1) await loginAccount(me, FIELDS, NOW);
    for (let i = 0; i < 10; i += 1) await loginAccount(me, { ...FIELDS, password: `guess${i}`, aigis: forged }, NOW);

    expect(hoyolab.appLogin).toHaveBeenCalledTimes(5);
  });

  it("正常的兩步驟流程不會被誤擋：打錯一次密碼、圖形驗證、email 驗證碼打錯一次，第五次照樣完成連結", async () => {
    const captcha = { sessionId: "session-1", captchaId: "captcha-1", riskType: "slide" };
    const solved = JSON.stringify({ sessionId: "session-1", captcha_id: "captcha-1", lot_number: "lot", pass_token: "pass", gen_time: "1700000000", captcha_output: "out" });
    hoyolab.appLogin
      .mockResolvedValueOnce({ kind: "error", retcode: -3208, message: "帳號或密碼錯誤" })
      .mockResolvedValueOnce({ kind: "captcha", captcha })
      .mockResolvedValueOnce({ kind: "email", verify: VERIFY })
      .mockResolvedValueOnce({ kind: "ok", stoken: "v2_stoken", mid: "mid_x", aid: "42" });
    hoyolab.verifyEmailCode.mockResolvedValueOnce({ ok: false, message: "email 驗證碼錯了或過期了，請重新輸入" }).mockResolvedValueOnce({ ok: true });

    expect(await loginAccount(me, { ...FIELDS, password: "typo" }, NOW)).toMatchObject({ ok: false, error: "帳號或密碼錯誤" });
    expect(await loginAccount(me, FIELDS, NOW)).toMatchObject({ step: "captcha" });
    expect(await loginAccount(me, { ...FIELDS, aigis: solved }, NOW)).toMatchObject({ step: "email" });
    expect(await loginAccount(me, { ...FIELDS, verify: VERIFY, code: "000000" }, NOW)).toMatchObject({ ok: false });
    expect(await loginAccount(me, { ...FIELDS, verify: VERIFY, code: "123456" }, NOW)).toMatchObject({ ok: true, accountId: (await accountRow()).id });
  });

  it("出錯時的 log 不寫帳號與密碼", async () => {
    const log = captureErrorLog();
    hoyolab.appLogin.mockRejectedValue(new Error(`boom ${PASSWORD}`));

    await expect(loginAccount(me, FIELDS)).rejects.toThrow();
    expect(loggedText(log)).not.toContain(PASSWORD);
    expect(loggedText(log)).not.toContain("me@example.com");
  });
});

// 失效標記也是寄過 login_expired 的紀錄 暫時讀不到時清掉的話 下一次換新被拒會再寄一次
describe("排程讀到登入過期、換新被拒之後暫時讀不到：login_expired 只寄一次", () => {
  it("電量排程：換新被拒之後有一輪連不上 HoYoLAB：失效標記留著，下一輪換新又被拒也不再寄", async () => {
    await linkAccount(me, LOGGED_IN);
    hoyolab.fetchNote.mockResolvedValueOnce(EXPIRED).mockResolvedValueOnce(OFFLINE).mockResolvedValue(EXPIRED);
    hoyolab.tokensFromStoken.mockResolvedValue({ ok: false, retcode: -100, message: "HoYoLAB 的登入已失效（代碼 -100），請重新登入" });

    await getNote(await accountRow());
    await getNote(await accountRow());
    expect((await accountRow()).cookieInvalid).toBe(true);
    await getNote(await accountRow());

    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ recipients: [me], module: "zzz", kind: "login_expired" }));
  });

  it("簽到：換新被拒、簽到時又連不上：失效標記留著，隔天再簽換新又被拒也不再寄", async () => {
    captureErrorLog();
    await linkAccount(me, LOGGED_IN);
    hoyolab.fetchCheckinInfo.mockResolvedValue(EXPIRED);
    hoyolab.signIn.mockResolvedValueOnce({ result: "failed", message: "連不上 HoYoLAB（逾時或網路錯誤），請稍後再試", cookieInvalid: false, retcode: null });
    hoyolab.signIn.mockResolvedValue({ result: "failed", message: "cookie 已失效", cookieInvalid: true, retcode: -100 });
    hoyolab.tokensFromStoken.mockResolvedValue({ ok: false, retcode: -100, message: "失效" });

    await checkin(await accountRow());
    expect((await accountRow()).cookieInvalid).toBe(true);
    await checkin(await accountRow());

    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ recipients: [me], module: "zzz", kind: "login_expired" }));
  });
});

describe("頁面讀到登入過期：在回應後換新（refreshOwnCookie）", () => {
  // cookie 失效標記看即時便箋 照星穹鐵道
  it("即時便箋：有 stoken 時讀取的結果標著可以自動換新、請你重新整理，不標失效；沒有 stoken 的照原本的訊息並帶著 cookie 失效", async () => {
    await linkAccount(me, LOGGED_IN);
    const { id } = await accountRow();
    hoyolab.fetchNote.mockResolvedValue(EXPIRED);

    expect(await noteFor(me, id)).toMatchObject({ ok: false, loginExpired: true, cookieInvalid: false, message: expect.stringContaining("重新整理") });

    await linkAccount(me, COOKIE);
    expect(await noteFor(me, id)).toMatchObject({ ok: false, loginExpired: false, cookieInvalid: true, message: "cookie 已失效" });
  });

  it("換新成功：同一個 HoYoLAB 帳號的每個角色都換成新的 cookie、清掉失效標記、讓帳號的快取失效；一分鐘內好幾次只換一次", async () => {
    hoyolab.fetchGameRoles.mockResolvedValue(ok([role(), role({ uid: "1000000002", region: "prod_gf_us" })]));
    await linkAccount(me, LOGGED_IN, "all");
    const { id } = await accountRow();

    expect(await refreshOwnCookie(me, id)).toBe("refreshed");
    expect(await refreshOwnCookie(me, id)).toBe("skipped");

    expect(hoyolab.tokensFromStoken).toHaveBeenCalledExactlyOnceWith("v2_stoken", "mid_x");
    expect(expiredTags()).toContain("zzz:accounts");
    expect((await storedCookies()).every((cookie) => cookie.includes("ltoken_v2=v2_new_lt") && cookie.includes("cookie_token_v2=v2_new_ct") && cookie.includes("stoken=v2_stoken"))).toBe(true);
  });

  it("換新也失敗（例如改了密碼）：標失效、寄一次網站通知請你重新登入", async () => {
    await linkAccount(me, LOGGED_IN);
    hoyolab.tokensFromStoken.mockResolvedValue({ ok: false, retcode: -100, message: "失效" });

    expect(await refreshOwnCookie(me, (await accountRow()).id)).toBe("expired");
    expect((await accountRow()).cookieInvalid).toBe(true);
    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ recipients: [me], module: "zzz", kind: "login_expired", url: "/zzz" }));
  });

  it("換新時連不上 HoYoLAB（暫時的）：不當成登入失效，不寄通知", async () => {
    await linkAccount(me, LOGGED_IN);
    hoyolab.tokensFromStoken.mockResolvedValue({ ok: false, retcode: null, message: "連不上 HoYoLAB（逾時或網路錯誤），請稍後再試" });

    expect(await refreshOwnCookie(me, (await accountRow()).id)).toBe("skipped");
    expect((await accountRow()).cookieInvalid).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  it("已經標成失效、貼上的 cookie（沒有 stoken）、別人的帳號 id：都不換新", async () => {
    await linkAccount(me, LOGGED_IN);
    const { id } = await accountRow();

    expect(await refreshOwnCookie(other, id)).toBe("skipped");
    await getDb().update(zzzAccounts).set({ cookieInvalid: true });
    expect(await refreshOwnCookie(me, id)).toBe("skipped");
    await linkAccount(me, COOKIE);
    expect(await refreshOwnCookie(me, id)).toBe("skipped");

    expect(hoyolab.tokensFromStoken).not.toHaveBeenCalled();
  });
});

describe("readWithRefresh：讀到登入過期而且有 stoken 時換新再讀一次", () => {
  it("換新後用新的 cookie 再讀；換新也被拒絕時回 expired", async () => {
    await linkAccount(me, LOGGED_IN);
    const account = await accountRow();
    hoyolab.fetchIndex.mockResolvedValueOnce(EXPIRED).mockResolvedValueOnce(ok(zzzIndex()));
    const read = (cookie: string) => hoyolab.fetchIndex(cookie, account.uid, account.region);

    const fresh = await readWithRefresh(account, LOGGED_IN, read);

    expect(fresh).toMatchObject({ result: { ok: true }, expired: false, cookie: expect.stringContaining("ltoken_v2=v2_new_lt") });
    expect(hoyolab.fetchIndex).toHaveBeenLastCalledWith(expect.stringContaining("ltoken_v2=v2_new_lt"), "1700000001", "prod_gf_sg");

    hoyolab.fetchIndex.mockResolvedValue(EXPIRED);
    hoyolab.tokensFromStoken.mockResolvedValue({ ok: false, retcode: -100, message: "失效" });
    expect(await readWithRefresh(account, LOGGED_IN, read)).toMatchObject({ result: { ok: false }, expired: true });
  });
});
