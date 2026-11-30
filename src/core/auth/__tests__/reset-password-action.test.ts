import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, form, loggedText, mocksOf } from "@/dev/test-helpers";

const SECRET = "s".repeat(32);
const USER_ID = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
const TOKEN = `${USER_ID}.1.1796011200000.${"R".repeat(43)}`;
const PASSWORD = "Plum blossom 2026";
const IP = "203.0.113.9";

stubCoreEnv({ SESSION_SECRET: SECRET });

const request = vi.hoisted(() => ({ ip: "203.0.113.9", jar: new Map<string, { value: string }>() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": `${request.ip}, 10.0.0.1` }),
  cookies: async () => ({
    get: (name: string) => (request.jar.has(name) ? { name, value: request.jar.get(name)!.value } : undefined),
    set: (name: string, value: string) => void request.jar.set(name, { value }),
    delete: (name: string) => void request.jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));
vi.mock("../password-reset", { spy: true });
vi.mock("../attempts", { spy: true });
vi.mock("../users", { spy: true });
vi.mock("../../push/service", () => ({ removeOtherSubscriptions: vi.fn() }));

const reset = mocksOf(await import("../password-reset"), "resetPasswordWithToken");
const attempts = mocksOf(await import("../attempts"), "recordAttempt");
const users = mocksOf(await import("../users"), "findSessionRow");
const { RESET_ATTEMPTS, clientKey } = await import("../attempts");
const { RESET_LINK_MESSAGES } = await import("../password-reset");
const { resetPasswordAction } = await import("../actions");
const { removeOtherSubscriptions } = await import("../../push/service");
const { audit, auditMergedFailure } = await import("@/dev/audit-stub");

const fields = (overrides: Record<string, string> = {}) => form({ token: TOKEN, username: "bob", newPassword: PASSWORD, confirmPassword: PASSWORD, ...overrides });

beforeEach(() => {
  request.ip = IP;
  request.jar.clear();
  reset.resetPasswordWithToken.mockReset().mockResolvedValue({ ok: true, userId: USER_ID, username: "bob" });
  attempts.recordAttempt.mockReset().mockResolvedValue({ allowed: true });
  users.findSessionRow.mockReset();
  vi.mocked(removeOtherSubscriptions).mockReset().mockResolvedValue(undefined);
});

describe("resetPasswordAction（成員用站長給的連結設新密碼）", () => {
  it("不用登入：沒有 cookie 也能設；成功後導回登入頁，用提示視窗告知", async () => {
    await expect(resetPasswordAction({}, fields())).rejects.toThrow("NEXT_REDIRECT:/login?reset=1");

    expect(reset.resetPasswordWithToken).toHaveBeenCalledWith(TOKEN, PASSWORD, expect.any(Date));
    expect(users.findSessionRow).not.toHaveBeenCalled();
  });

  it("成功後不直接登入（要用新密碼登入），這個帳號所有手機的通知也一起取消：所有裝置都登出了", async () => {
    await resetPasswordAction({}, fields()).catch(() => {});

    expect(request.jar.size).toBe(0);
    expect(removeOtherSubscriptions).toHaveBeenCalledExactlyOnceWith(USER_ID, null);
  });

  it("成功寫進操作紀錄：記是誰、IP 原文；不記密碼與連結", async () => {
    await resetPasswordAction({}, fields()).catch(() => {});

    expect(audit).toHaveBeenCalledTimes(1);
    const [actor, entry] = vi.mocked(audit).mock.calls[0];
    expect(actor).toEqual({ id: USER_ID, name: "bob", ip: IP });
    expect(entry).toMatchObject({ module: "auth", action: "重設密碼" });
    expect(JSON.stringify(vi.mocked(audit).mock.calls)).not.toContain(PASSWORD);
    expect(JSON.stringify(vi.mocked(audit).mock.calls)).not.toContain(TOKEN);
  });

  it("密碼已經換好、取消手機通知失敗_照樣導回登入頁，log 只記錯誤種類", async () => {
    const log = captureErrorLog();
    vi.mocked(removeOtherSubscriptions).mockRejectedValue(Object.assign(new Error(`delete ${USER_ID}`), { name: "PostgresError" }));

    await expect(resetPasswordAction({}, fields())).rejects.toThrow("NEXT_REDIRECT:/login?reset=1");
    expect(loggedText(log)).toContain("PostgresError");
    expect(loggedText(log)).not.toContain(USER_ID);
  });

  it("兩次輸入的新密碼不一樣_不送出", async () => {
    expect((await resetPasswordAction({}, fields({ confirmPassword: "Plum blossom 2025" }))).error).toBeTruthy();
    expect(reset.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it("每次送出都記一次嘗試（依 IP 的雜湊，不是原本的 IP）", async () => {
    await resetPasswordAction({}, fields()).catch(() => {});

    expect(attempts.recordAttempt).toHaveBeenCalledWith(RESET_ATTEMPTS, clientKey(IP), expect.any(Date));
    expect(JSON.stringify(attempts.recordAttempt.mock.calls)).not.toContain(IP);
  });

  it("同一個 IP 嘗試太多次_先擋下，不檢查連結也不改密碼，記一筆會合併的紀錄", async () => {
    attempts.recordAttempt.mockResolvedValue({ allowed: false, retryAfterMs: 30 * 60_000 });

    expect(await resetPasswordAction({}, fields())).toEqual({ error: "嘗試次數太多，請 30 分鐘後再試" });
    expect(reset.resetPasswordWithToken).not.toHaveBeenCalled();
    expect(auditMergedFailure).toHaveBeenCalledWith({ id: null, name: "（未登入）", ip: IP }, expect.objectContaining({ module: "auth" }));
  });

  it.each([
    ["invalid", "連結無效"],
    ["expired", "連結過期"],
  ] as const)("連結 %s_顯示原因、不導走，記一筆會合併的失敗紀錄（外人能一直觸發）", async (reason, target) => {
    reset.resetPasswordWithToken.mockResolvedValue({ ok: false, reason, error: RESET_LINK_MESSAGES[reason] });

    expect(await resetPasswordAction({}, fields())).toEqual({ error: RESET_LINK_MESSAGES[reason] });
    expect(auditMergedFailure).toHaveBeenCalledWith({ id: null, name: "（未登入）", ip: IP }, { module: "auth", action: "重設密碼失敗", target });
    expect(audit).not.toHaveBeenCalled();
    expect(removeOtherSubscriptions).not.toHaveBeenCalled();
  });

  it("新密碼不合規則_顯示原因", async () => {
    reset.resetPasswordWithToken.mockResolvedValue({ ok: false, reason: "weak", error: "密碼至少 8 個字元" });

    expect(await resetPasswordAction({}, fields({ newPassword: "short", confirmPassword: "short" }))).toEqual({ error: "密碼至少 8 個字元" });
  });

  it("資料庫出錯_只回摘要，log 只記錯誤種類", async () => {
    const log = captureErrorLog();
    reset.resetPasswordWithToken.mockRejectedValue(Object.assign(new Error(`update core_users ${USER_ID}`), { name: "PostgresError" }));

    expect(await resetPasswordAction({}, fields())).toEqual({ error: "暫時無法重設密碼，請稍後再試" });
    expect(loggedText(log)).toContain("PostgresError");
    expect(loggedText(log)).not.toContain(USER_ID);
  });
});
