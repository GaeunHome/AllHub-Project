import { describe, expect, it, vi } from "vitest";
import { fakeFetch } from "@/dev/fake-fetch";
import { captureErrorLog, loggedText } from "@/dev/test-helpers";

const { appLogin, fetchGameRoles, fetchIndex, tokensFromStoken, verifyEmailCode } = await import("../hoyolab");

const COOKIE = "ltoken_v2=v2_top_secret; ltuid_v2=42";
const ok = (data: unknown) => Response.json({ retcode: 0, message: "OK", data });
const query = (url: string) => Object.fromEntries(new URL(url).searchParams);
const endpoint = (url: string) => `${new URL(url).origin}${new URL(url).pathname}`;
const headersOf = (call: { init: RequestInit }) => call.init.headers as Record<string, string>;

describe("fetchGameRoles：用 cookie 查這個 HoYoLAB 帳號底下的絕區零角色", () => {
  it("game_biz 是 nap_global（星穹鐵道是 hkrpg_global，同一個介面）", async () => {
    const hoyolab = fakeFetch(() => ok({ list: [{ game_uid: "1700000001", region: "prod_gf_sg", nickname: "繩匠", level: 50, region_name: "TW, HK, MO" }] }));
    vi.stubGlobal("fetch", hoyolab.impl);

    const result = await fetchGameRoles(COOKIE);

    expect(endpoint(hoyolab.urls[0])).toBe("https://api-account-os.hoyolab.com/account/binding/api/getUserGameRolesByCookie");
    expect(query(hoyolab.urls[0])).toEqual({ game_biz: "nap_global" });
    expect(result).toEqual({ ok: true, data: [{ uid: "1700000001", nickname: "繩匠", region: "prod_gf_sg", regionName: "TW, HK, MO", level: 50 }] });
  });
});

describe("fetchIndex：戰績首頁（game_record_zzz 的 index）", () => {
  it("帶 server、role_id 與 DS；送出的 cookie 拿掉 stoken", async () => {
    const hoyolab = fakeFetch(() => ok({ stats: { active_days: 3 }, cur_head_icon_url: "https://act-webstatic.hoyoverse.com/head.png" }));
    vi.stubGlobal("fetch", hoyolab.impl);

    const result = await fetchIndex(`${COOKIE}; ltmid_v2=m; stoken=v2_secret_stoken`, "1700000001", "prod_gf_sg");

    expect(endpoint(hoyolab.urls[0])).toBe("https://sg-act-public-api.hoyolab.com/event/game_record_zzz/api/zzz/index");
    expect(query(hoyolab.urls[0])).toEqual({ server: "prod_gf_sg", role_id: "1700000001" });
    expect(headersOf(hoyolab.calls[0]).ds).toMatch(/^\d+,[a-z0-9]{6},[0-9a-f]{32}$/);
    expect(headersOf(hoyolab.calls[0]).Cookie).toBe(`${COOKIE}; ltmid_v2=m`);
    expect(result).toMatchObject({ ok: true, data: { avatar: "https://act-webstatic.hoyoverse.com/head.png", activeDays: 3 } });
  });

  it.each([
    ["逾時", new DOMException("The operation was aborted due to timeout", "TimeoutError")],
    ["header 不合法（錯誤訊息含 cookie 原文）", new TypeError(`Headers.append: "${COOKIE}\n" is an invalid header value.`)],
  ])("%s_回失敗結果_不丟例外_訊息與 log 不含 cookie", async (_name, error) => {
    const log = captureErrorLog();
    vi.stubGlobal("fetch", fakeFetch(() => Promise.reject(error)).impl);

    const index = await fetchIndex(COOKIE, "1700000001", "prod_gf_sg");
    const roles = await fetchGameRoles(COOKIE);

    expect(index).toMatchObject({ ok: false, cookieInvalid: false, message: expect.stringContaining("連不上 HoYoLAB") });
    expect(roles.ok).toBe(false);
    expect(JSON.stringify([index, roles])).not.toContain("top_secret");
    expect(loggedText(log)).not.toContain("top_secret");
  });

  it("回應不是 JSON（被擋或維護時的網頁）_說格式不同；log 只記路徑與 HTTP 狀態碼", async () => {
    const log = captureErrorLog();
    vi.stubGlobal("fetch", fakeFetch(() => new Response("<html>ltoken_v2=v2_top_secret</html>", { status: 503 })).impl);

    expect(await fetchIndex(COOKIE, "1700000001", "prod_gf_sg")).toEqual({ ok: false, retcode: null, message: "HoYoLAB 回應格式和預期不同", cookieInvalid: false });
    expect(loggedText(log)).toContain("/event/game_record_zzz/api/zzz/index");
    expect(loggedText(log)).toContain("HTTP 503");
    expect(loggedText(log)).not.toContain("top_secret");
  });
});

describe("帳號密碼登入與換新：HoYoLAB App 的介面（跟星穹鐵道同一套 HoYoverse 帳號）", () => {
  const login = { account: "me@example.com", password: "p@ssw0rd!", deviceId: "device12345abcde" };

  it("appLogin：帳號密碼加密後才送（請求裡沒有原文），帶 App 的標頭、device id 與 DS", async () => {
    const hoyolab = fakeFetch(() => ok({ token: { token: "v2_stoken" }, user_info: { aid: "123", mid: "mid-1" } }));
    vi.stubGlobal("fetch", hoyolab.impl);

    expect(await appLogin(login)).toEqual({ kind: "ok", stoken: "v2_stoken", mid: "mid-1", aid: "123" });
    const [call] = hoyolab.calls;
    expect(call.url).toBe("https://sg-public-api.hoyoverse.com/account/ma-passport/api/appLoginByPassword");
    expect(JSON.stringify(call.init)).not.toContain("me@example.com");
    expect(JSON.stringify(call.init)).not.toContain("p@ssw0rd!");
    expect(headersOf(call)).toMatchObject({ "x-rpc-app_id": "c9oqaq3s3gu8", "x-rpc-client_type": "2", "x-rpc-aigis_v4": "true", "x-rpc-device_id": "device12345abcde" });
  });

  it("verifyEmailCode 與 tokensFromStoken：照 genshin.py 的 verify_for_component 與 getBySToken", async () => {
    const hoyolab = fakeFetch((_call, index) => (index === 0 ? ok(null) : ok({ tokens: [{ token_type: 2, token: "v2_lt" }, { token_type: 4, token: "v2_ct" }] })));
    vi.stubGlobal("fetch", hoyolab.impl);

    expect(await verifyEmailCode("ticket-1", "123456")).toEqual({ ok: true });
    expect(await tokensFromStoken("v2_stoken", "mid-1")).toEqual({ ok: true, ltoken: "v2_lt", cookieToken: "v2_ct" });
    expect(hoyolab.urls).toEqual(["https://sg-public-api.hoyoverse.com/account/ma-verifier/api/verifyActionTicketPartly", "https://sg-public-api.hoyoverse.com/account/ma-passport/token/getBySToken"]);
    expect(hoyolab.calls[0].body).toEqual({ action_type: "verify_for_component", action_ticket: "ticket-1", email_captcha: "123456", verify_method: 2 });
    expect(headersOf(hoyolab.calls[1])).toMatchObject({ Cookie: "stoken=v2_stoken; mid=mid-1" });
    expect(hoyolab.calls[1].body).toEqual({ dst_token_types: [2, 4] });
  });
});
