import { refresh, revalidateTag, updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureErrorLog, form, mocksOf, updated } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../service/accounts", { spy: true });
vi.mock("../../service/link", { spy: true });
vi.mock("../../service/login", { spy: true });

const service = {
  ...mocksOf(await import("../../service/accounts"), "removeAccount"),
  ...mocksOf(await import("../../service/link"), "linkAccount"),
  ...mocksOf(await import("../../service/login"), "loginAccount"),
};
const { linkAccountAction, loginAccountAction, removeAccountAction } = await import("../actions");

const LOGIN = { account: "me@example.com", password: "pw", deviceId: "abcdefghij123456" };

beforeEach(() => {
  service.linkAccount.mockReset().mockResolvedValue({ ok: true, message: "已連結", accountId: 1 });
  service.loginAccount.mockReset().mockResolvedValue({ ok: true, message: "已連結", accountId: 1 });
  service.removeAccount.mockReset().mockResolvedValue(undefined);
});

describe("絕區零的 Server Action：寫入後用 updateTag 讓帳號的 tag 失效", () => {
  it.each([
    ["linkAccountAction", () => linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" }))],
    ["loginAccountAction", () => loginAccountAction({}, form(LOGIN))],
    ["removeAccountAction", () => removeAccountAction({}, form({ accountId: "1" }))],
  ] as const)("%s_zzz:accounts", async (_name, run) => {
    await run();

    expect(updated()).toEqual(["zzz:accounts"]);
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

  it("連結中途丟出預期外的錯誤_不知道寫了沒有，照樣失效", async () => {
    captureErrorLog();
    service.linkAccount.mockRejectedValue(new Error("boom"));

    await linkAccountAction({}, form({ cookie: "ltoken_v2=x; ltuid_v2=1" }));

    expect(updated()).toEqual(["zzz:accounts"]);
  });
});
