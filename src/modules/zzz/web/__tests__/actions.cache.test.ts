import { refresh, revalidateTag, updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureErrorLog, form, mocksOf, updated } from "@/dev/test-helpers";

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

const LOGIN = { account: "me@example.com", password: "pw", deviceId: "abcdefghij123456" };

beforeEach(() => {
  service.linkAccount.mockReset().mockResolvedValue({ ok: true, message: "已連結", accountId: 1 });
  service.loginAccount.mockReset().mockResolvedValue({ ok: true, message: "已連結", accountId: 1 });
  service.removeAccount.mockReset().mockResolvedValue(undefined);
  service.setBatteryThreshold.mockReset().mockResolvedValue(true);
  service.setAutoRedeem.mockReset().mockResolvedValue({ ok: true });
  service.checkinAccount.mockReset().mockResolvedValue({ ok: true, message: "簽到成功", accountChanged: false });
  service.redeemCodeFor.mockReset().mockResolvedValue({ ok: true, message: "獎勵會寄到遊戲內信箱" });
});

describe("絕區零的 Server Action：寫入後用 updateTag 讓帳號的 tag 失效", () => {
  it.each([
    ["linkAccountAction", ["zzz:accounts"], () => linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" }))],
    ["loginAccountAction", ["zzz:accounts"], () => loginAccountAction({}, form(LOGIN))],
    // 試過的兌換碼跟著帳號刪 兌換碼那一塊也要重讀
    ["removeAccountAction", ["zzz:accounts", "zzz:redeem-codes"], () => removeAccountAction({}, form({ accountId: "1" }))],
    ["setThresholdAction", ["zzz:accounts"], () => setThresholdAction({}, form({ accountId: "1", threshold: "200" }))],
    ["setAutoRedeemAction", ["zzz:accounts"], () => setAutoRedeemAction({}, form({ accountId: "1", enabled: "true" }))],
  ] as const)("%s_%j", async (_name, tags, run) => {
    await run();

    expect(updated()).toEqual([...tags].sort());
    expect(revalidateTag).not.toHaveBeenCalled();
    // updateTag 已經會讓這次回應帶著重新算繪的頁面 再呼叫 refresh 是多餘的
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ["連結：還要先選伺服器", () => (service.linkAccount.mockResolvedValue({ ok: false, roles: [] }), linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" })))],
    ["連結：沒貼 cookie", () => linkAccountAction({}, form({ cookie: "  " }))],
    ["登入：要圖形驗證", () => (service.loginAccount.mockResolvedValue({ step: "captcha", captcha: { sessionId: "s", captchaId: "c", riskType: "slide" } }), loginAccountAction({}, form(LOGIN)))],
    ["登入：密碼錯", () => (service.loginAccount.mockResolvedValue({ ok: false, error: "帳號或密碼錯誤" }), loginAccountAction({}, form(LOGIN)))],
    ["移除：帳號 id 不正確", () => removeAccountAction({}, form({ accountId: "abc" }))],
  ])("%s_沒寫入就不失效", async (_name, run) => {
    await run();

    expect(updateTag).not.toHaveBeenCalled();
  });

  // 今天簽了沒放在快取裡 帳號的 tag 標著所有 HoYoLAB 的快取 只在 cookie 失效標記改了時才失效
  it("立即簽到_簽到狀態失效；cookie 失效標記改了才連帳號一起失效；預期外的錯誤兩個都失效", async () => {
    await checkinAction({}, form({ accountId: "1" }));
    expect(updated()).toEqual(["zzz:checkin"]);

    vi.mocked(updateTag).mockClear();
    service.checkinAccount.mockResolvedValue({ ok: false, error: "cookie 已失效", accountChanged: true });
    await checkinAction({}, form({ accountId: "1" }));
    expect(updated()).toEqual(["zzz:accounts", "zzz:checkin"]);

    vi.mocked(updateTag).mockClear();
    captureErrorLog();
    service.checkinAccount.mockRejectedValue(new Error("boom"));
    await checkinAction({}, form({ accountId: "1" }));
    expect(updated()).toEqual(["zzz:accounts", "zzz:checkin"]);
  });

  it("兌換不寫資料庫、不動 cookie 失效標記_不讓快取失效；自動兌換打不開（缺 cookie 欄位）也不失效", async () => {
    await redeemCodeAction({}, form({ accountId: "1", code: "ZZZGIFT" }));
    service.setAutoRedeem.mockResolvedValue({ ok: false, error: "兌換需要 cookie 裡的 cookie_token_v2" });
    await setAutoRedeemAction({}, form({ accountId: "1", enabled: "true" }));

    expect(updateTag).not.toHaveBeenCalled();
  });

  it("連結中途丟出預期外的錯誤_不知道寫了沒有，照樣失效", async () => {
    captureErrorLog();
    service.linkAccount.mockRejectedValue(new Error("boom"));

    await linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" }));

    expect(updated()).toEqual(["zzz:accounts"]);
  });
});
