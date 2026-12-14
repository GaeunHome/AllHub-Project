import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_SESSION } from "@/dev/session-stub";
import { captureErrorLog, loggedText, mocksOf } from "@/dev/test-helpers";
import { accountView } from "../../dev/fixtures";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../../service/accounts", { spy: true });
vi.mock("../../service/refresh", () => ({ refreshOwnCookie: vi.fn() }));

const accounts = mocksOf(await import("../../service/accounts"), "syncCookieInvalid");
const refresh = mocksOf(await import("../../service/refresh"), "refreshOwnCookie");
const { after } = await import("next/server");
const { refreshLoginAfter, syncCookieFlagAfter } = await import("../cookie-flag");

const account = (cookieInvalid: boolean) => accountView({ cookieInvalid });
/** 執行排進 after() 的工作 正式環境要等回應送出後才跑 */
const runAfter = async () => {
  for (const [task] of vi.mocked(after).mock.calls) await (task as () => Promise<unknown>)();
};

beforeEach(() => {
  vi.mocked(after).mockReset();
  accounts.syncCookieInvalid.mockReset().mockResolvedValue(true);
  refresh.refreshOwnCookie.mockReset().mockResolvedValue("refreshed");
});

describe("syncCookieFlagAfter：HoYoLAB 回應的 cookie 狀態寫回帳號的標記", () => {
  it("跟帳號上的標記一樣_不排工作、不寫資料庫", () => {
    syncCookieFlagAfter(TEST_SESSION.id, account(true), true);
    syncCookieFlagAfter(TEST_SESSION.id, account(false), false);

    expect(after).not.toHaveBeenCalled();
  });

  it("null（讀的結果看不出 cookie 好壞，例如連不上）_不排工作，已經標成失效的也不清掉", () => {
    syncCookieFlagAfter(TEST_SESSION.id, account(true), null);
    syncCookieFlagAfter(TEST_SESSION.id, account(false), null);

    expect(after).not.toHaveBeenCalled();
  });

  it("不一樣_回應送出後才寫回（快取函式裡不能寫入），帶登入者與這個帳號的 id", async () => {
    syncCookieFlagAfter(TEST_SESSION.id, account(false), true);

    expect(accounts.syncCookieInvalid).not.toHaveBeenCalled();
    await runAfter();
    expect(accounts.syncCookieInvalid).toHaveBeenCalledWith(TEST_SESSION.id, 3, true);
  });

  it("寫回失敗_log 只記錯誤種類，不記錯誤內容", async () => {
    const log = captureErrorLog();
    accounts.syncCookieInvalid.mockRejectedValue(new Error("connection to 10.0.0.1 failed: password=hunter2"));

    syncCookieFlagAfter(TEST_SESSION.id, account(true), false);
    await runAfter();

    expect(loggedText(log)).toContain("同步 cookie 狀態失敗");
    expect(loggedText(log)).not.toContain("hunter2");
  });
});

describe("refreshLoginAfter：讀到登入過期而且有 stoken 時，回應後換新", () => {
  it("讀得到或過期但沒有 stoken_不排工作", () => {
    refreshLoginAfter(TEST_SESSION.id, 3, { ok: true });
    refreshLoginAfter(TEST_SESSION.id, 3, { ok: false, loginExpired: false });

    expect(after).not.toHaveBeenCalled();
  });

  it("登入過期_回應送出後才換新，帶登入者與這個帳號的 id；換新出錯只記 log", async () => {
    const log = captureErrorLog();
    refresh.refreshOwnCookie.mockRejectedValue(new Error("stoken=v2_secret"));

    refreshLoginAfter(TEST_SESSION.id, 3, { ok: false, loginExpired: true });
    expect(refresh.refreshOwnCookie).not.toHaveBeenCalled();
    await runAfter();

    expect(refresh.refreshOwnCookie).toHaveBeenCalledWith(TEST_SESSION.id, 3);
    expect(loggedText(log)).not.toContain("v2_secret");
  });
});
