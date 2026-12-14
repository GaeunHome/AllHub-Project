import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, requireModule, requireSession } from "@/dev/session-stub";
import { captureErrorLog, form, loggedText, mocksOf } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../service/accounts", { spy: true });
vi.mock("../../service/link", { spy: true });
vi.mock("../../service/login", { spy: true });
vi.mock("../../service/checkin", { spy: true });
vi.mock("../../service/redeem", { spy: true });

const service = {
  ...mocksOf(await import("../../service/accounts"), "removeAccount", "setBatteryThreshold", "setAutoRedeem"),
  ...mocksOf(await import("../../service/checkin"), "checkinAccount"),
  ...mocksOf(await import("../../service/redeem"), "redeemCodeFor"),
  ...mocksOf(await import("../../service/link"), "linkAccount"),
  ...mocksOf(await import("../../service/login"), "loginAccount"),
};
const { checkinAction, linkAccountAction, loginAccountAction, redeemCodeAction, removeAccountAction, setAutoRedeemAction, setThresholdAction } = await import("../actions");

const PASSWORD = "Sup3r-secret-pw";
const FIELDS = { account: "me@example.com", password: PASSWORD, deviceId: "abcdefghij123456" };
const CAPTCHA = { sessionId: "session-1", captchaId: "captcha-1", riskType: "slide" };
const VERIFY = '{"risk_ticket":"rt-1","verify_str":"{}"}';
const ROLES = [{ uid: "1700000001", nickname: "繩匠", server: "台港澳服", level: 50, selected: true }];
const dbError = () => Object.assign(new Error('Failed query: update "zzz_accounts" params: ltoken_v2=secret-detail'), { name: "DrizzleQueryError" });

beforeEach(() => {
  requireSession.mockReset();
  requireModule.mockClear();
  service.linkAccount.mockReset().mockResolvedValue({ ok: true, message: "已連結", accountId: 1 });
  service.loginAccount.mockReset().mockResolvedValue({ ok: true, message: "已連結 繩匠（台港澳服，1700000001）", accountId: 9 });
  service.removeAccount.mockReset().mockResolvedValue(undefined);
  service.setBatteryThreshold.mockReset().mockResolvedValue(true);
  service.setAutoRedeem.mockReset().mockResolvedValue({ ok: true });
  service.checkinAccount.mockReset().mockResolvedValue({ ok: true, message: "簽到成功", accountChanged: false });
  service.redeemCodeFor.mockReset().mockResolvedValue({ ok: true, message: "獎勵會寄到遊戲內信箱" });
});

describe("先檢查登入與模組權限（zzz）", () => {
  it.each([
    ["linkAccountAction", () => linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" }))],
    ["loginAccountAction", () => loginAccountAction({}, form(FIELDS))],
    ["removeAccountAction", () => removeAccountAction({}, form({ accountId: "1" }))],
  ])("%s_沒登入時不呼叫 service（帳號密碼不送出）", async (_name, run) => {
    requireSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    await expect(run()).rejects.toThrow("NEXT_REDIRECT");
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled();
    expect(requireModule).toHaveBeenCalledWith("zzz");
  });
});

describe("擁有權：一律用登入者的 id 呼叫 service，表單的帳號 id 只決定操作哪一個", () => {
  it.each([
    ["linkAccountAction", () => linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" })), "linkAccount"],
    ["loginAccountAction", () => loginAccountAction({}, form(FIELDS)), "loginAccount"],
    ["removeAccountAction", () => removeAccountAction({}, form({ accountId: "7" })), "removeAccount"],
    ["checkinAction", () => checkinAction({}, form({ accountId: "7" })), "checkinAccount"],
    ["setThresholdAction", () => setThresholdAction({}, form({ accountId: "7", threshold: "200" })), "setBatteryThreshold"],
    ["setAutoRedeemAction", () => setAutoRedeemAction({}, form({ accountId: "7", enabled: "true" })), "setAutoRedeem"],
    ["redeemCodeAction", () => redeemCodeAction({}, form({ accountId: "7", code: "ZZZGIFT" })), "redeemCodeFor"],
  ] as const)("%s_帶的是登入者（bob）的 id", async (_name, run, method) => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    await run();

    expect(service[method].mock.calls[0][0]).toBe(OTHER_SESSION.id);
  });

  it("removeAccountAction_表單的帳號 id 原樣交給 service（service 只刪自己的）", async () => {
    await removeAccountAction({}, form({ accountId: "7" }));

    expect(service.removeAccount).toHaveBeenCalledWith(TEST_SESSION.id, 7);
  });

  it.each(["abc", "0", "-1", "99999999999"])("removeAccountAction 帳號 id 是 %s_請重新整理頁面，不呼叫 service", async (accountId) => {
    expect((await removeAccountAction({}, form({ accountId }))).error).toContain("重新整理頁面");
    expect(service.removeAccount).not.toHaveBeenCalled();
  });
});

describe("帳號設定與兌換的欄位", () => {
  it.each([
    ["checkinAction 帳號 id", () => checkinAction({}, form({ accountId: "abc" }))],
    ["setThresholdAction 帳號 id", () => setThresholdAction({}, form({ accountId: "0", threshold: "200" }))],
    ["setAutoRedeemAction 開關不是 true／false", () => setAutoRedeemAction({}, form({ accountId: "1", enabled: "yes" }))],
    ["redeemCodeAction 帳號 id", () => redeemCodeAction({}, form({ accountId: "-1", code: "ZZZGIFT" }))],
  ])("%s 不正確_請重新整理頁面，不呼叫 service", async (_name, run) => {
    expect((await run()).error).toContain("重新整理頁面");
    for (const fn of Object.values(service)) expect(fn).not.toHaveBeenCalled();
  });

  it.each(["-1", "1001", "1.5", "abc"])("電量門檻 %s_要是 0–1000 的整數", async (threshold) => {
    expect((await setThresholdAction({}, form({ accountId: "1", threshold }))).error).toContain("0–1000");
    expect(service.setBatteryThreshold).not.toHaveBeenCalled();
  });

  it("電量門檻留空_改回預設；帳號不是自己的（service 找不到）_請重新整理", async () => {
    expect(await setThresholdAction({}, form({ accountId: "1", threshold: " " }))).toEqual({ message: "已改回預設門檻" });
    expect(service.setBatteryThreshold).toHaveBeenCalledWith(TEST_SESSION.id, 1, null);

    service.setBatteryThreshold.mockResolvedValue(false);
    expect(await setThresholdAction({}, form({ accountId: "1", threshold: "200" }))).toEqual({ error: "找不到這個帳號，請重新整理頁面" });
  });

  it("兌換碼原樣交給 service（整理與驗證在 service）", async () => {
    await redeemCodeAction({}, form({ accountId: "1", code: " zzz gift " }));

    expect(service.redeemCodeFor).toHaveBeenCalledWith(TEST_SESSION.id, 1, " zzz gift ");
  });
});

describe("linkAccountAction：先選伺服器", () => {
  it("第一步問有哪些角色；第二步帶著勾選的 UID 連結", async () => {
    service.linkAccount.mockResolvedValueOnce({ ok: false, roles: ROLES });

    expect(await linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" }))).toEqual({ roles: ROLES });
    expect(service.linkAccount).toHaveBeenLastCalledWith(TEST_SESSION.id, "ltoken_v2=x; ltuid_v2=1", "ask");

    const second = form({ cookie: "ltoken_v2=x; ltuid_v2=1", step: "choose" });
    second.append("uid", "1700000001");
    expect(await linkAccountAction({}, second)).toEqual({ message: "已連結", accountId: 1 });
    expect(service.linkAccount).toHaveBeenLastCalledWith(TEST_SESSION.id, "ltoken_v2=x; ltuid_v2=1", ["1700000001"]);
  });
});

describe("loginAccountAction：用 HoYoverse 帳號密碼連結", () => {
  it("帶著表單的帳號、密碼、device id 與驗證的結果", async () => {
    await loginAccountAction({}, form({ ...FIELDS, verify: VERIFY, code: " 123456 " }));

    expect(service.loginAccount).toHaveBeenCalledWith(TEST_SESSION.id, { ...FIELDS, verify: VERIFY, code: "123456" });
  });

  it.each([
    // Geetest 的程式網址經 externalAssetUrl 開發時改寫到假伺服器
    ["要圖形驗證", { step: "captcha", captcha: CAPTCHA }, { captcha: { ...CAPTCHA, script: "https://static.geetest.com/v4/gt4.js" } }],
    ["要 email 驗證", { step: "email", verify: VERIFY }, { verify: VERIFY }],
    ["好幾個伺服器都有角色", { step: "roles", roles: ROLES, cookie: "ltoken_v2=x; stoken=y" }, { roles: ROLES, cookie: "ltoken_v2=x; stoken=y" }],
  ])("%s_回傳下一步", async (_name, result, state) => {
    service.loginAccount.mockResolvedValue(result);

    expect(await loginAccountAction({}, form(FIELDS))).toEqual(state);
  });

  it("只有一個角色（service 直接連結）_成功訊息、剛連結的帳號 id 與提醒", async () => {
    service.loginAccount.mockResolvedValue({ ok: true, message: "已連結 繩匠（台港澳服，1700000001）", warning: "提醒", accountId: 9 });

    expect(await loginAccountAction({}, form(FIELDS))).toEqual({ message: "已連結 繩匠（台港澳服，1700000001）", warning: "提醒", accountId: 9 });
  });

  it("非預期錯誤_回摘要；log 只記錯誤種類，不記帳號與密碼", async () => {
    const log = captureErrorLog();
    service.loginAccount.mockRejectedValue(Object.assign(new Error(`boom ${FIELDS.account} ${PASSWORD}`), { name: "DrizzleQueryError" }));

    expect((await loginAccountAction({}, form(FIELDS))).error).toContain("詳見伺服器 log");
    expect(loggedText(log)).toContain("DrizzleQueryError");
    expect(loggedText(log)).not.toContain(PASSWORD);
    expect(loggedText(log)).not.toContain(FIELDS.account);
  });
});

describe("非預期錯誤顯示在表單上（不會跳錯誤畫面）_log 只記錯誤種類", () => {
  it.each([
    ["linkAccountAction", "連結帳號", () => (service.linkAccount.mockRejectedValue(dbError()), linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" })))],
    ["removeAccountAction", "移除帳號", () => (service.removeAccount.mockRejectedValue(dbError()), removeAccountAction({}, form({ accountId: "1" })))],
  ])("%s_回摘要不丟例外", async (_name, action, run) => {
    const log = captureErrorLog();

    expect(await run()).toEqual({ error: `${action}失敗（詳見伺服器 log）` });
    expect(loggedText(log)).toContain("[zzz]");
    expect(loggedText(log)).not.toContain("secret-detail");
  });
});
