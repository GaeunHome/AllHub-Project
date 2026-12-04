import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, form, mocksOf } from "@/dev/test-helpers";

const SECRET = "s".repeat(32);
const USER_ID = "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f";
const PASSWORD = "Correct horse battery";
const NEW_PASSWORD = "Plum blossom 2026";

stubCoreEnv({ SESSION_SECRET: SECRET });

/** next/headers 只能在請求裡用 所以換成假的 cookie 與 header */
const request = vi.hoisted(() => ({
  ip: "203.0.113.1",
  jar: new Map<string, { value: string; options?: Record<string, unknown> }>(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": request.ip }),
  cookies: async () => ({
    get: (name: string) => (request.jar.has(name) ? { name, value: request.jar.get(name)!.value } : undefined),
    set: (name: string, value: string, options?: Record<string, unknown>) => void request.jar.set(name, { value, options }),
    delete: (name: string) => void request.jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

const users = vi.hoisted(() => ({ updateAvatar: vi.fn(), authenticate: vi.fn(), changePassword: vi.fn(), findSessionUser: vi.fn(), hasAnyUser: vi.fn(), deleteOwnAccount: vi.fn(), updateNickname: vi.fn(), logoutOtherSessions: vi.fn() }));
// 登入檢查讀的是帶最後上線的那一份 包住 findSessionUser 各測試照舊設定它
vi.mock("../users", () => ({
  ...users,
  LAST_SEEN_INTERVAL_MS: 3_600_000,
  touchLastSeen: vi.fn(),
  findSessionRow: async (claims: unknown) => {
    const user = await users.findSessionUser(claims);
    return user ? { user, lastSeenAt: new Date() } : null;
  },
}));
vi.mock("../../push/service", () => ({ removeOtherSubscriptions: vi.fn() }));
// 驗證碼本身另外測 這裡預設答對 專心測登入流程
vi.mock("../captcha", { spy: true });

const captcha = mocksOf(await import("../captcha"), "takeCaptchaToken", "verifyCaptcha");
const { audit, auditActor, auditLoginFailure } = await import("@/dev/audit-stub");
const { changePasswordAction, deleteAccountAction, login, logout, logoutOtherDevicesAction, updateAvatarAction, updateNicknameAction } = await import("../actions");
const { SESSION_COOKIE, signSession, verifySessionToken } = await import("../session");
const { removeOtherSubscriptions } = await import("../../push/service");

// 再輸入密碼的錯誤次數存在 core_rate_limits 用真的資料庫才測得到同時送出
setupTestDb();

let ipSeq = 0;
beforeEach(() => {
  // 失敗次數限制是模組層級的狀態 每個測試換一個 IP 才不會互相影響
  request.ip = `203.0.113.${++ipSeq}`;
  request.jar.clear();
  Object.values(users).forEach((fn) => fn.mockReset());
  captcha.takeCaptchaToken.mockReset().mockResolvedValue("captcha-token");
  captcha.verifyCaptcha.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

/** 登入失敗會故意等 1 秒 測試用假時鐘快轉 */
async function settle<T>(promise: Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const result = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await vi.advanceTimersByTimeAsync(1000);
  const outcome = await result;
  if ("error" in outcome) throw outcome.error;
  return outcome.value;
}

describe("login", () => {
  it("帳號密碼正確_設定 session cookie（sub=使用者 id、ver=session 版本）並導向首頁", async () => {
    users.authenticate.mockResolvedValue({ id: USER_ID, sessionVersion: 4 });

    await expect(login({}, form({ username: "Alice", password: PASSWORD }))).rejects.toThrow("NEXT_REDIRECT:/");

    expect(users.authenticate).toHaveBeenCalledWith("Alice", PASSWORD);
    const cookie = request.jar.get(SESSION_COOKIE)!;
    expect(await verifySessionToken(cookie.value, SECRET)).toEqual({ userId: USER_ID, version: 4 });
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("帳號不存在與密碼錯誤_訊息一樣都是「帳號或密碼錯誤」_不設 cookie_保留帳號欄位", async () => {
    users.authenticate.mockResolvedValue(null);

    const state = await settle(login({}, form({ username: "nobody", password: PASSWORD })));

    expect(state).toEqual({ error: "帳號或密碼錯誤", username: "nobody" });
    expect(request.jar.has(SESSION_COOKIE)).toBe(false);
    expect(JSON.stringify(state)).not.toContain(PASSWORD);
  });

  it("登入失敗會等 1 秒才回應（拖慢連續猜測）", async () => {
    users.authenticate.mockResolvedValue(null);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    let done = false;
    const pending = login({}, form({ username: "alice", password: "wrong" })).then(() => (done = true));

    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(done).toBe(true);
  });

  it("同一個 IP 錯 5 次_第 6 次就算密碼正確也先擋下", async () => {
    users.authenticate.mockResolvedValue(null);
    for (let i = 0; i < 5; i++) await settle(login({}, form({ username: "alice", password: "wrong" })));
    users.authenticate.mockResolvedValue({ id: USER_ID, sessionVersion: 1 });

    const state = await login({}, form({ username: "alice", password: PASSWORD }));

    expect(state.error).toMatch(/^錯誤次數太多，請 \d+ 分鐘後再試$/);
    expect(request.jar.has(SESSION_COOKIE)).toBe(false);
    expect(users.authenticate).toHaveBeenCalledTimes(5);
  });

  it("驗證碼錯誤_回「驗證碼錯誤，請重新輸入」；還沒檢查密碼，不算帳號的失敗次數", async () => {
    captcha.verifyCaptcha.mockResolvedValue(false);

    expect(await login({}, form({ username: "alice", password: PASSWORD, captcha: "AAAAA" }))).toEqual({ error: "驗證碼錯誤，請重新輸入", username: "alice" });
    expect(users.authenticate).not.toHaveBeenCalled();
    expect(request.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("驗證碼錯誤也算這個 IP 的一次失敗：錯 5 次後就先擋下", async () => {
    captcha.verifyCaptcha.mockResolvedValue(false);
    for (let i = 0; i < 5; i++) await login({}, form({ username: "alice", password: PASSWORD, captcha: "AAAAA" }));
    captcha.verifyCaptcha.mockResolvedValue(true);
    users.authenticate.mockResolvedValue({ id: USER_ID, sessionVersion: 1 });

    const state = await login({}, form({ username: "alice", password: PASSWORD, captcha: "K7MRX" }));

    expect(state.error).toMatch(/^錯誤次數太多，請 \d+ 分鐘後再試$/);
    expect(users.authenticate).not.toHaveBeenCalled();
  });

  it("被 IP 擋下時也清掉驗證碼 cookie（每次送出後都換一張）", async () => {
    users.authenticate.mockResolvedValue(null);
    for (let i = 0; i < 5; i++) await settle(login({}, form({ username: "alice", password: "wrong", captcha: "K7MRX" })));
    captcha.takeCaptchaToken.mockClear();

    await login({}, form({ username: "alice", password: PASSWORD, captcha: "K7MRX" }));

    expect(captcha.takeCaptchaToken).toHaveBeenCalledWith("login");
  });

  it("帳號已停用（密碼正確才會知道）_說明已停用、不設 cookie", async () => {
    users.authenticate.mockResolvedValue({ id: USER_ID, sessionVersion: 1, disabled: true });

    const state = await login({}, form({ username: "alice", password: PASSWORD }));

    expect(state).toEqual({ error: "這個帳號已停用，請聯絡站長", username: "alice" });
    expect(request.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("資料庫出錯_回摘要不丟例外_log 只記錯誤種類", async () => {
    const log = captureErrorLog();
    const error = new Error("connect ECONNREFUSED postgresql://postgres:db-secret@host");
    error.name = "PostgresError";
    users.authenticate.mockRejectedValue(error);

    const state = await login({}, form({ username: "alice", password: PASSWORD }));

    expect(state.error).toBe("暫時無法登入，請稍後再試");
    expect(JSON.stringify(log.mock.calls)).not.toContain("db-secret");
    expect(JSON.stringify(log.mock.calls)).toContain("PostgresError");
  });
});

describe("changePasswordAction", () => {
  async function loggedIn(userId = USER_ID, version = 1) {
    request.jar.set(SESSION_COOKIE, { value: await signSession({ userId, version }, SECRET) });
    users.findSessionUser.mockImplementation(async (claims: { userId: string; version: number }) =>
      claims.userId === userId && claims.version === version ? { id: userId, username: "alice" } : null,
    );
  }
  const passwords = (current: string, next: string, confirm = next) => form({ currentPassword: current, newPassword: next, confirmPassword: confirm });

  it("沒登入_導向登入頁_不變更", async () => {
    users.findSessionUser.mockResolvedValue(null);

    await expect(changePasswordAction({}, passwords(PASSWORD, NEW_PASSWORD))).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(users.changePassword).not.toHaveBeenCalled();
  });

  it("兩次輸入的新密碼不一樣_不變更", async () => {
    await loggedIn();

    expect(await changePasswordAction({}, passwords(PASSWORD, NEW_PASSWORD, `${NEW_PASSWORD}!`))).toEqual({ error: "兩次輸入的新密碼不一樣" });
    expect(users.changePassword).not.toHaveBeenCalled();
  });

  it("目前密碼錯誤_回錯誤訊息_cookie 不變", async () => {
    await loggedIn();
    const before = request.jar.get(SESSION_COOKIE)!.value;
    users.changePassword.mockResolvedValue({ ok: false, reason: "wrong_password", error: "目前的密碼不正確" });

    expect(await changePasswordAction({}, passwords("wrong password!!", NEW_PASSWORD))).toEqual({ error: "目前的密碼不正確" });
    expect(request.jar.get(SESSION_COOKIE)!.value).toBe(before);
  });

  it("目前密碼連續錯 5 次_先鎖住，不再驗證（依帳號計算，換 IP 也一樣）", async () => {
    // 失敗次數依帳號累計 用另一個帳號才不會被前面的測試影響
    await loggedIn("0b6f3c1e-9d2a-4f6b-8c7d-2e3f4a5b6c7d");
    users.changePassword.mockResolvedValue({ ok: false, reason: "wrong_password", error: "目前的密碼不正確" });
    for (let i = 0; i < 5; i++) {
      request.ip = `198.51.100.${i}`;
      await changePasswordAction({}, passwords("wrong password!!", NEW_PASSWORD));
    }

    request.ip = "198.51.100.99";
    const state = await changePasswordAction({}, passwords(PASSWORD, NEW_PASSWORD));

    expect(state.error).toMatch(/^錯誤次數太多，請 \d+ 分鐘後再試$/);
    expect(users.changePassword).toHaveBeenCalledTimes(5);
  });

  it("改好密碼：其他手機的通知跟舊的登入一起失效 這支手機留著 打錯密碼不動", async () => {
    await loggedIn();
    vi.mocked(removeOtherSubscriptions).mockClear();
    users.changePassword.mockResolvedValue({ ok: false, reason: "wrong_password", error: "目前的密碼不正確" });
    await changePasswordAction({}, passwords("wrong password!!", NEW_PASSWORD));
    expect(removeOtherSubscriptions).not.toHaveBeenCalled();

    users.changePassword.mockResolvedValue({ ok: true, sessionVersion: 2 });
    const fields = passwords(PASSWORD, NEW_PASSWORD);
    fields.set("pushEndpoint", "https://fcm.googleapis.com/fcm/send/1");
    await changePasswordAction({}, fields);

    expect(removeOtherSubscriptions).toHaveBeenCalledWith(USER_ID, "https://fcm.googleapis.com/fcm/send/1");
  });

  it("資料庫出錯_回摘要不丟例外", async () => {
    captureErrorLog();
    await loggedIn();
    users.changePassword.mockRejectedValue(new Error("db down"));

    expect(await changePasswordAction({}, passwords(PASSWORD, NEW_PASSWORD))).toEqual({ error: "變更密碼失敗（詳見伺服器 log）" });
  });
});

describe("logoutOtherDevicesAction（登出其他裝置）", () => {
  const OTHER_USER = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

  async function loggedIn(userId = USER_ID, version = 1) {
    request.jar.set(SESSION_COOKIE, { value: await signSession({ userId, version }, SECRET) });
    users.findSessionUser.mockImplementation(async (claims: { userId: string; version: number }) =>
      claims.userId === userId && claims.version === version ? { id: userId, username: "alice", role: "member" } : null,
    );
  }

  it("沒登入_導向登入頁，不變更", async () => {
    users.findSessionUser.mockResolvedValue(null);

    await expect(logoutOtherDevicesAction({}, form({ password: PASSWORD }))).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(users.logoutOtherSessions).not.toHaveBeenCalled();
  });

  it("密碼正確_版本加一後替這台重發 cookie：這台保持登入、帶新版本，成功訊息給提示視窗", async () => {
    await loggedIn();
    users.logoutOtherSessions.mockResolvedValue({ ok: true, sessionVersion: 2 });

    const state = await logoutOtherDevicesAction({}, form({ password: PASSWORD }));

    expect(users.logoutOtherSessions).toHaveBeenCalledWith(USER_ID, PASSWORD);
    expect(await verifySessionToken(request.jar.get(SESSION_COOKIE)!.value, SECRET)).toEqual({ userId: USER_ID, version: 2 });
    expect(state.error).toBeUndefined();
    expect(state.message).toBeTruthy();
  });

  it("只能登出自己的其他裝置：使用者 id 來自 session，表單帶別人的 id 也不理", async () => {
    await loggedIn();
    users.logoutOtherSessions.mockResolvedValue({ ok: true, sessionVersion: 2 });

    await logoutOtherDevicesAction({}, form({ password: PASSWORD, userId: OTHER_USER }));

    expect(users.logoutOtherSessions).toHaveBeenCalledExactlyOnceWith(USER_ID, PASSWORD);
  });

  it("其他手機的通知跟舊的登入一起失效，這支手機留著；密碼錯誤時不動", async () => {
    await loggedIn();
    vi.mocked(removeOtherSubscriptions).mockClear();
    users.logoutOtherSessions.mockResolvedValue({ ok: false, reason: "wrong_password", error: "密碼不正確" });
    await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }));
    expect(removeOtherSubscriptions).not.toHaveBeenCalled();

    users.logoutOtherSessions.mockResolvedValue({ ok: true, sessionVersion: 2 });
    await logoutOtherDevicesAction({}, form({ password: PASSWORD, pushEndpoint: "https://fcm.googleapis.com/fcm/send/1" }));

    expect(removeOtherSubscriptions).toHaveBeenCalledWith(USER_ID, "https://fcm.googleapis.com/fcm/send/1");
  });

  it("密碼錯誤_回錯誤訊息，cookie 不變", async () => {
    await loggedIn();
    const before = request.jar.get(SESSION_COOKIE)!.value;
    users.logoutOtherSessions.mockResolvedValue({ ok: false, reason: "wrong_password", error: "密碼不正確" });

    expect(await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }))).toEqual({ error: "密碼不正確" });
    expect(request.jar.get(SESSION_COOKIE)!.value).toBe(before);
  });

  it("密碼連續錯 5 次_先鎖住，不再驗證（跟改密碼、刪除帳號一樣依帳號計算）", async () => {
    await loggedIn("2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f");
    users.logoutOtherSessions.mockResolvedValue({ ok: false, reason: "wrong_password", error: "密碼不正確" });
    for (let i = 0; i < 5; i++) {
      request.ip = `198.51.100.${i}`;
      await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }));
    }

    const state = await logoutOtherDevicesAction({}, form({ password: PASSWORD }));

    expect(state.error).toMatch(/^錯誤次數太多，請 \d+ 分鐘後再試$/);
    expect(users.logoutOtherSessions).toHaveBeenCalledTimes(5);
  });

  it("寫進操作紀錄（不記密碼）", async () => {
    await loggedIn();
    users.logoutOtherSessions.mockResolvedValue({ ok: true, sessionVersion: 2 });

    await logoutOtherDevicesAction({}, form({ password: PASSWORD }));

    expect(vi.mocked(audit).mock.calls.map(([, entry]) => entry)).toContainEqual(expect.objectContaining({ module: "auth", action: "登出其他裝置", outcome: "success" }));
    expect(JSON.stringify(vi.mocked(audit).mock.calls)).not.toContain(PASSWORD);
  });
});

describe("deleteAccountAction", () => {
  const OTHER_USER = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

  async function loggedIn(userId = USER_ID) {
    request.jar.set(SESSION_COOKIE, { value: await signSession({ userId, version: 1 }, SECRET) });
    users.findSessionUser.mockImplementation(async (claims: { userId: string }) => (claims.userId === userId ? { id: userId, username: "alice", role: "member" } : null));
  }

  it("沒登入_導向登入頁_不刪除", async () => {
    users.findSessionUser.mockResolvedValue(null);

    await expect(deleteAccountAction({}, form({ password: PASSWORD }))).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(users.deleteOwnAccount).not.toHaveBeenCalled();
  });

  it("密碼正確_刪除帳號、刪掉這台裝置的 cookie，導向登入頁並說明已刪除", async () => {
    await loggedIn();
    users.deleteOwnAccount.mockResolvedValue({ ok: true });

    await expect(deleteAccountAction({}, form({ password: PASSWORD }))).rejects.toThrow("NEXT_REDIRECT:/login?deleted=1");

    expect(users.deleteOwnAccount).toHaveBeenCalledWith(USER_ID, PASSWORD);
    expect(request.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("密碼錯誤或唯一的站長_顯示原因、cookie 不變", async () => {
    await loggedIn();
    const before = request.jar.get(SESSION_COOKIE)!.value;
    users.deleteOwnAccount.mockResolvedValueOnce({ ok: false, reason: "wrong_password", error: "密碼不正確" });
    users.deleteOwnAccount.mockResolvedValueOnce({ ok: false, reason: "last_owner", error: "你是唯一的站長，不能刪除自己的帳號" });

    expect(await deleteAccountAction({}, form({ password: "wrong password!!" }))).toEqual({ error: "密碼不正確" });
    expect(await deleteAccountAction({}, form({ password: PASSWORD }))).toEqual({ error: "你是唯一的站長，不能刪除自己的帳號" });
    expect(request.jar.get(SESSION_COOKIE)!.value).toBe(before);
  });

  it("密碼連續錯 5 次_先鎖住，不再驗證（跟改密碼共用、依帳號計算）", async () => {
    await loggedIn(OTHER_USER);
    users.deleteOwnAccount.mockResolvedValue({ ok: false, reason: "wrong_password", error: "密碼不正確" });
    for (let i = 0; i < 5; i++) await deleteAccountAction({}, form({ password: "wrong password!!" }));

    const state = await deleteAccountAction({}, form({ password: PASSWORD }));

    expect(state.error).toMatch(/^錯誤次數太多，請 \d+ 分鐘後再試$/);
    expect(users.deleteOwnAccount).toHaveBeenCalledTimes(5);
  });

  it("資料庫出錯_回摘要不丟例外、不刪 cookie", async () => {
    captureErrorLog();
    await loggedIn();
    users.deleteOwnAccount.mockRejectedValue(new Error("db down"));

    expect(await deleteAccountAction({}, form({ password: PASSWORD }))).toEqual({ error: "刪除帳號失敗（詳見伺服器 log）" });
    expect(request.jar.has(SESSION_COOKIE)).toBe(true);
  });
});

describe("再輸入密碼的錯誤次數存在資料庫：先記一次再驗密碼（跟登入一樣）", () => {
  const VICTIM = "3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b";
  const WRONG = { ok: false, reason: "wrong_password", error: "密碼不正確" };
  /** 驗密碼要花時間 同時送出的請求才會擠在一起 */
  const slowWrong = () => new Promise((resolve) => setTimeout(() => resolve(WRONG), 50));

  async function loggedIn(userId = VICTIM) {
    request.jar.set(SESSION_COOKIE, { value: await signSession({ userId, version: 1 }, SECRET) });
    users.findSessionUser.mockImplementation(async (claims: { userId: string }) => (claims.userId === userId ? { id: userId, username: "alice", role: "member" } : null));
  }

  it.each([
    ["changePasswordAction", users.changePassword, () => changePasswordAction({}, form({ currentPassword: "wrong password!!", newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }))],
    ["logoutOtherDevicesAction", users.logoutOtherSessions, () => logoutOtherDevicesAction({}, form({ password: "wrong password!!" }))],
    ["deleteAccountAction", users.deleteOwnAccount, () => deleteAccountAction({}, form({ password: "wrong password!!" }))],
  ])("%s：偷到 cookie 的人同時送 20 次，最多只有 5 次真的驗密碼", async (_name, verify, send) => {
    await loggedIn();
    verify.mockImplementation(slowWrong);

    const states = await Promise.all(Array.from({ length: 20 }, send));

    expect(verify.mock.calls.length).toBeLessThanOrEqual(5);
    expect(states.filter((state) => state.error?.startsWith("錯誤次數太多"))).toHaveLength(20 - verify.mock.calls.length);
    expect(await logoutOtherDevicesAction({}, form({ password: PASSWORD }))).toMatchObject({ error: expect.stringMatching(/^錯誤次數太多/) });
  });

  it("三個動作共用同一個依帳號的次數", async () => {
    await loggedIn();
    users.changePassword.mockResolvedValue(WRONG);
    users.logoutOtherSessions.mockResolvedValue(WRONG);
    users.deleteOwnAccount.mockResolvedValue(WRONG);
    for (let i = 0; i < 2; i++) await changePasswordAction({}, form({ currentPassword: "wrong password!!", newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }));
    for (let i = 0; i < 3; i++) await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }));

    expect(await deleteAccountAction({}, form({ password: PASSWORD }))).toMatchObject({ error: expect.stringMatching(/^錯誤次數太多/) });
    expect(users.deleteOwnAccount).not.toHaveBeenCalled();
  });

  it("換一個執行個體（模組重新載入，像 serverless 的另一台）：前面記的次數照樣算", async () => {
    await loggedIn();
    users.logoutOtherSessions.mockResolvedValue(WRONG);
    for (let i = 0; i < 5; i++) await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }));

    vi.resetModules();
    const fresh = await import("../actions");
    const state = await fresh.logoutOtherDevicesAction({}, form({ password: PASSWORD }));

    expect(state.error).toMatch(/^錯誤次數太多/);
    expect(users.logoutOtherSessions).toHaveBeenCalledTimes(5);
  });

  it("密碼對了就歸零：之前錯的次數不再算", async () => {
    await loggedIn();
    users.logoutOtherSessions.mockResolvedValue(WRONG);
    for (let i = 0; i < 4; i++) await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }));
    users.logoutOtherSessions.mockResolvedValueOnce({ ok: true, sessionVersion: 2 });
    await logoutOtherDevicesAction({}, form({ password: PASSWORD }));

    for (let i = 0; i < 5; i++) await logoutOtherDevicesAction({}, form({ password: "wrong password!!" }));

    expect(users.logoutOtherSessions).toHaveBeenCalledTimes(10);
  });

  it("新密碼不合規則：不驗目前的密碼，也不用掉次數", async () => {
    await loggedIn();
    users.changePassword.mockResolvedValue(WRONG);
    for (let i = 0; i < 6; i++) expect((await changePasswordAction({}, form({ currentPassword: PASSWORD, newPassword: "short", confirmPassword: "short" }))).error).toBeTruthy();
    expect(users.changePassword).not.toHaveBeenCalled();

    await changePasswordAction({}, form({ currentPassword: "wrong password!!", newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }));

    expect(users.changePassword).toHaveBeenCalledOnce();
  });
});

describe("updateAvatarAction", () => {
  it("沒登入_導向登入頁_不寫入", async () => {
    users.findSessionUser.mockResolvedValue(null);

    await expect(updateAvatarAction({}, form({ avatar: "cat" }))).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(users.updateAvatar).not.toHaveBeenCalled();
  });

  it("只改登入者自己的：表單塞別人的 id 也沒有用", async () => {
    request.jar.set(SESSION_COOKIE, { value: await signSession({ userId: USER_ID, version: 1 }, SECRET) });
    users.findSessionUser.mockResolvedValue({ id: USER_ID, username: "alice", nickname: null, avatar: null, role: "member" });
    users.updateAvatar.mockResolvedValue({ ok: true, avatar: "cat" });

    await updateAvatarAction({}, form({ avatar: "cat", userId: "someone-else" }));

    expect(users.updateAvatar).toHaveBeenCalledWith(USER_ID, "cat");
  });
});

describe("updateNicknameAction", () => {
  async function loggedIn() {
    request.jar.set(SESSION_COOKIE, { value: await signSession({ userId: USER_ID, version: 1 }, SECRET) });
    users.findSessionUser.mockResolvedValue({ id: USER_ID, username: "alice", nickname: null, role: "member" });
  }

  it("沒登入_導向登入頁_不寫入", async () => {
    users.findSessionUser.mockResolvedValue(null);

    await expect(updateNicknameAction({}, form({ nickname: "小明" }))).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(users.updateNickname).not.toHaveBeenCalled();
  });

  it("只能改自己：使用者 id 來自 session，表單多帶別人的 id 也沒有用；不用輸入密碼", async () => {
    await loggedIn();
    users.updateNickname.mockResolvedValue({ ok: true, nickname: "小明" });

    const state = await updateNicknameAction({}, form({ nickname: "小明", userId: "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d" }));

    expect(state.error).toBeUndefined();
    expect(users.updateNickname).toHaveBeenCalledExactlyOnceWith(USER_ID, "小明");
  });

  it("規則不符_原因回給表單", async () => {
    await loggedIn();
    users.updateNickname.mockResolvedValue({ ok: false, error: "暱稱最多 20 個字" });

    expect(await updateNicknameAction({}, form({ nickname: "一".repeat(21) }))).toEqual({ error: "暱稱最多 20 個字" });
  });

  it("資料庫出錯_回摘要不丟例外", async () => {
    captureErrorLog();
    await loggedIn();
    users.updateNickname.mockRejectedValue(new Error("db down"));

    expect(await updateNicknameAction({}, form({ nickname: "小明" }))).toEqual({ error: "更新暱稱失敗（詳見伺服器 log）" });
  });
});

describe("logout", () => {
  it("刪掉這台裝置的 cookie 並導向登入頁", async () => {
    request.jar.set(SESSION_COOKIE, { value: "token" });

    await expect(logout()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(request.jar.has(SESSION_COOKIE)).toBe(false);
  });
});

describe("登入與登出寫進操作紀錄", () => {
  const success = { id: USER_ID, sessionVersion: 1, disabled: false };
  const STRANGER = { id: null, name: "（未登入）", ip: "" };

  beforeEach(() => {
    audit.mockClear();
    auditLoginFailure.mockClear();
    captcha.takeCaptchaToken.mockResolvedValue("token");
    captcha.verifyCaptcha.mockResolvedValue(true);
  });

  it("登入成功：記是誰、哪個 IP；帳號名稱照登入規則整理過", async () => {
    users.authenticate.mockResolvedValue(success);

    await expect(login({}, form({ username: "Alice", password: PASSWORD }))).rejects.toThrow("NEXT_REDIRECT:/");

    expect(audit).toHaveBeenCalledWith({ id: USER_ID, name: "alice", ip: request.ip }, expect.objectContaining({ module: "auth", action: "登入成功" }));
  });

  it("登入失敗：交給會合併的紀錄，不帶密碼", async () => {
    users.authenticate.mockResolvedValue(null);

    await settle(login({}, form({ username: "alice", password: "wrong-password" })));

    expect(auditLoginFailure).toHaveBeenCalledWith({ ...STRANGER, ip: request.ip }, "alice");
    expect(JSON.stringify(auditLoginFailure.mock.calls)).not.toContain("wrong-password");
    expect(audit).not.toHaveBeenCalled();
  });

  it("停用的帳號密碼正確：記成失敗，寫出原因", async () => {
    users.authenticate.mockResolvedValue({ ...success, disabled: true });

    await login({}, form({ username: "alice", password: PASSWORD }));

    expect(audit.mock.calls[0][1]).toMatchObject({ action: "登入失敗", outcome: "failure", detail: "帳號已停用" });
  });

  it("登出：記是誰；沒有登入的人按登出不記", async () => {
    auditActor.mockResolvedValueOnce({ id: USER_ID, name: "alice", ip: request.ip });
    await expect(logout()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(audit.mock.calls[0][1]).toMatchObject({ action: "登出" });

    audit.mockClear();
    auditActor.mockResolvedValueOnce({ id: null, name: "（未登入）", ip: request.ip });
    await expect(logout()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(audit).not.toHaveBeenCalled();
  });

  it("讀不到登入者時一樣登出得掉", async () => {
    auditActor.mockRejectedValueOnce(new Error("資料庫忙碌"));

    await expect(logout()).rejects.toThrow("NEXT_REDIRECT:/login");
  });
});
