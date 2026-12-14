import "server-only";
import { logError } from "@/core/errors";
import { externalFetch } from "@/core/external-url";
import { requestCookie } from "./cookie";
import { generateDs } from "./ds";
import { appLoginDs, encryptCredential, interpretAppLogin, interpretEmailVerify, interpretTokens, passportDs, PASSPORT_APP_ID, type LoginStep, type TokenResult } from "./passport";
import { interpretWith, parseGameRoles, parseIndex, type GameRole, type HoyolabResult, type ZzzIndex } from "./responses";

// HoYoLAB 國際服的非官方介面 還沒用真實帳號驗證
// 改版就可能失效 呼叫端都要能處理失敗

const GAME_BIZ = "nap_global";
const ROLES_URL = `https://api-account-os.hoyolab.com/account/binding/api/getUserGameRolesByCookie?game_biz=${GAME_BIZ}`;
const RECORD_BASE = "https://sg-act-public-api.hoyolab.com/event/game_record_zzz/api/zzz";
const APP_LOGIN_URL = "https://sg-public-api.hoyoverse.com/account/ma-passport/api/appLoginByPassword";
const VERIFY_EMAIL_URL = "https://sg-public-api.hoyoverse.com/account/ma-verifier/api/verifyActionTicketPartly";
const TOKEN_BY_STOKEN_URL = "https://sg-public-api.hoyoverse.com/account/ma-passport/token/getBySToken";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

/** stoken 只在換新時送 一般的介面用不到 */
function headers(cookie: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    Cookie: requestCookie(cookie),
    "User-Agent": USER_AGENT,
    Origin: "https://act.hoyolab.com",
    Referer: "https://act.hoyolab.com/",
    "x-rpc-app_version": "1.5.0",
    "x-rpc-client_type": "5",
    "x-rpc-language": "zh-tw",
    ...extra,
  };
}

/** header 只有帳號密碼登入用得到 */
async function send(url: string, init: RequestInit): Promise<{ json: unknown; header: (name: string) => string | null }> {
  let response: Response;
  let text: string;
  try {
    response = await externalFetch(url, { ...init, cache: "no-store" });
    text = await response.text();
  } catch (error) {
    // 錯誤訊息可能帶著 header 裡的 cookie 只記錯誤種類
    logError("zzz", "呼叫 HoYoLAB 失敗", error, new URL(url).pathname);
    return { json: { localError: "連不上 HoYoLAB（逾時或網路錯誤），請稍後再試" }, header: () => null };
  }
  const header = (name: string) => response.headers.get(name);
  try {
    return { json: JSON.parse(text), header };
  } catch {
    // 被擋或維護時回的是網頁 內容可能帶有帳號資料 只記狀態碼 畫面照樣說格式不同
    console.error("[zzz] HoYoLAB 的回應不是 JSON", new URL(url).pathname, `HTTP ${response.status}`);
    return { json: null, header };
  }
}

async function call(url: string, init: RequestInit): Promise<unknown> {
  return (await send(url, init)).json;
}

/** 戰績類的介面都是 GET 而且帶 DS */
function recordGet(cookie: string, path: string, query: Record<string, string>): Promise<unknown> {
  return call(`${RECORD_BASE}/${path}?${new URLSearchParams(query)}`, { headers: headers(cookie, { ds: generateDs() }) });
}

export async function fetchGameRoles(cookie: string): Promise<HoyolabResult<GameRole[]>> {
  return interpretWith(await call(ROLES_URL, { headers: headers(cookie) }), parseGameRoles);
}

/** 戰績首頁 遊戲頭像與基本統計 */
export async function fetchIndex(cookie: string, uid: string, region: string): Promise<HoyolabResult<ZzzIndex>> {
  return interpretWith(await recordGet(cookie, "index", { server: region, role_id: uid }), parseIndex);
}

/** HoYoLAB App 的標頭 照 genshin.py 的 APP_LOGIN_HEADERS */
const appHeaders = (extra: Record<string, string>) => ({
  "User-Agent": USER_AGENT,
  "Content-Type": "application/json",
  "x-rpc-app_id": PASSPORT_APP_ID,
  "x-rpc-client_type": "2",
  ...extra,
});

/**
 * 帳號密碼用公鑰加密後才送 log 只記路徑 不記帳號密碼
 * deviceId 同一次登入的每一步要一樣 不然會一直要 email 驗證
 */
export async function appLogin(input: { account: string; password: string; deviceId: string; aigis?: string; verify?: string }): Promise<LoginStep> {
  const body = { account: encryptCredential(input.account), password: encryptCredential(input.password) };
  const extra: Record<string, string> = { "x-rpc-aigis_v4": "true", "x-rpc-app_version": "4.8.0", "x-rpc-sdk_version": "2.2.0", "x-rpc-device_id": input.deviceId, ds: appLoginDs(body) };
  if (input.aigis) extra["x-rpc-aigis"] = input.aigis;
  if (input.verify) extra["x-rpc-verify"] = input.verify;
  const { json, header } = await send(APP_LOGIN_URL, { method: "POST", headers: appHeaders(extra), body: JSON.stringify(body) });
  return interpretAppLogin(json, header);
}

/** HoYoverse 已經把驗證碼寄到帳號的 email 這裡只驗證 */
export async function verifyEmailCode(ticket: string, code: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const body = { action_type: "verify_for_component", action_ticket: ticket, email_captcha: code, verify_method: 2 };
  return interpretEmailVerify(await call(VERIFY_EMAIL_URL, { method: "POST", headers: appHeaders({}), body: JSON.stringify(body) }));
}

/** 用 stoken 換新 cookie 只帶 stoken 與 mid */
export async function tokensFromStoken(stoken: string, mid: string): Promise<TokenResult> {
  const json = await call(TOKEN_BY_STOKEN_URL, {
    method: "POST",
    headers: { ...appHeaders({ ds: passportDs() }), Cookie: `stoken=${stoken}; mid=${mid}` },
    body: JSON.stringify({ dst_token_types: [2, 4] }),
  });
  return interpretTokens(json);
}
