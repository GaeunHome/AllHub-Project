import { isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, loggedText, mocksOf, textOf } from "@/dev/test-helpers";

stubCoreEnv();

const USER_ID = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
const TOKEN = `${USER_ID}.1.1796011200000.${"R".repeat(43)}`;

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("../actions", () => ({ resetPasswordAction: vi.fn(), login: vi.fn() }));
vi.mock("..", () => ({ currentSession: vi.fn(), requireSession: vi.fn() }));
vi.mock("../password-reset", { spy: true });
const users = vi.hoisted(() => ({ hasAnyUser: vi.fn() }));
vi.mock("../users", () => users);

const reset = mocksOf(await import("../password-reset"), "findResetTarget");
const session = mocksOf(await import(".."), "currentSession", "requireSession");
const { RESET_LINK_MESSAGES } = await import("../password-reset");
const { ResetGate } = await import("../reset-password-page");
const { ResetDoneNotice } = await import("../login-page");
const { ResetDoneToast } = await import("../reset-done-toast");

const render = async (params: Record<string, string | string[] | undefined>) => renderToStaticMarkup((await ResetGate({ searchParams: Promise.resolve(params) })) as ReactElement);

beforeEach(() => {
  reset.findResetTarget.mockReset().mockResolvedValue({ ok: true, userId: USER_ID, username: "bob" });
  session.currentSession.mockReset();
  session.requireSession.mockReset();
});

describe("重設密碼頁", () => {
  it("有效的連結_只有新密碼與確認兩個欄位與送出鈕；連結跟著表單送出，帳號給密碼管理工具", async () => {
    const markup = await render({ token: TOKEN });

    expect(reset.findResetTarget).toHaveBeenCalledWith(TOKEN, expect.any(Date));
    expect(markup.match(/type="password"/g)).toHaveLength(2);
    expect(markup).toContain('name="newPassword"');
    expect(markup).toContain('name="confirmPassword"');
    expect(markup.match(/autocomplete="new-password"/gi)).toHaveLength(2);
    expect(markup).toMatch(/<input[^>]*type="hidden"[^>]*name="token"[^>]*value="[^"]+"|<input[^>]*name="token"[^>]*type="hidden"/);
    expect(markup).toContain(`value="${TOKEN}"`);
    expect(markup).toMatch(/<input[^>]*autocomplete="username"[^>]*value="bob"|<input[^>]*value="bob"[^>]*autocomplete="username"/i);
    expect(markup.match(/<button[^>]*type="submit"|<button(?![^>]*type=)[^>]*>/g)?.length).toBeGreaterThanOrEqual(1);
    expect(textOf(markup)).toContain("bob");
  });

  it("不用登入就打得開：不檢查登入", async () => {
    await render({ token: TOKEN });

    expect(session.currentSession).not.toHaveBeenCalled();
    expect(session.requireSession).not.toHaveBeenCalled();
  });

  it.each([
    ["過期", { ok: false, problem: "expired" } as const, RESET_LINK_MESSAGES.expired],
    ["無效或用過", { ok: false, problem: "invalid" } as const, RESET_LINK_MESSAGES.invalid],
  ])("連結%s_寫清楚並請找站長重新產生，不顯示表單", async (_name, target, message) => {
    reset.findResetTarget.mockResolvedValue(target);

    const markup = await render({ token: TOKEN });

    expect(textOf(markup)).toContain(message);
    expect(textOf(markup)).toContain("站長");
    expect(markup).not.toMatch(/<form|<input/);
  });

  it("網址沒有連結_當成無效，不查資料庫", async () => {
    const markup = await render({});

    expect(textOf(markup)).toContain("站長");
    expect(markup).not.toMatch(/<form|<input/);
    expect(reset.findResetTarget).not.toHaveBeenCalled();
  });

  it("查不到資料庫_說暫時無法檢查，log 只記錯誤種類", async () => {
    const log = captureErrorLog();
    reset.findResetTarget.mockRejectedValue(Object.assign(new Error(`select ${USER_ID}`), { name: "PostgresError" }));

    const markup = await render({ token: TOKEN });

    expect(textOf(markup)).toContain("暫時無法");
    expect(markup).not.toMatch(/<form|<input/);
    expect(loggedText(log)).toContain("PostgresError");
    expect(loggedText(log)).not.toContain(USER_ID);
  });
});

describe("設好新密碼後導回登入頁（?reset=1）", () => {
  it("用提示視窗告知；其他情況不出現", async () => {
    const shown = await ResetDoneNotice({ searchParams: Promise.resolve({ reset: "1" }) });

    expect(isValidElement(shown) && shown.type).toBe(ResetDoneToast);
    expect(await ResetDoneNotice({ searchParams: Promise.resolve({}) })).toBeNull();
    expect(await ResetDoneNotice({ searchParams: Promise.resolve({ reset: "yes" }) })).toBeNull();
  });
});
