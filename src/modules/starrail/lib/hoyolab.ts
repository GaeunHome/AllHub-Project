import "server-only";
import { randomUUID } from "node:crypto";
import { logError } from "@/core/errors";
import { externalFetch } from "@/core/external-url";
import { interpretActCalendar, type ActCalendarResult } from "./calendar";
import { interpretCharacters, type CharacterList } from "./characters";
import { cookieKeys, requestCookie, withAccountIds } from "./cookie";
import { generateDs } from "./ds";
import { ENDGAME_ENDPOINTS, interpretEndgame, type EndgameMode, type EndgameResult, type EndgameSchedule } from "./endgame";
import { appLoginDs, encryptCredential, interpretAppLogin, interpretEmailVerify, interpretTokens, passportDs, PASSPORT_APP_ID, type LoginStep, type TokenResult } from "./passport";
import { interpretPeak, type PeakResult } from "./peak";
import { explainLedgerLogin, interpretLedger, type LedgerResult } from "./ledger";
import { interpretRedeem, type RedeemOutcome } from "./redeem";
import {
  interpretSign,
  interpretWith,
  parseCheckinInfo,
  parseDailyNote,
  parseExpeditions,
  parseGameRoles,
  parseProfile,
  type CheckinInfo,
  type CheckinOutcome,
  type DailyNote,
  type Expedition,
  type GameRole,
  type HoyolabResult,
  type Profile,
} from "./responses";
import { CHECKIN_ACT_ID } from "./urls";
import { interpretWarpLogin, interpretWarpPage, quoteBigCursors, type WarpCursor, type WarpPage } from "./warps";

// HoYoLAB 國際服的非官方介面 還沒用真實帳號驗證
// 改版就可能失效 呼叫端都要能處理失敗

const GAME_BIZ = "hkrpg_global";
const ROLES_URL = `https://api-account-os.hoyolab.com/account/binding/api/getUserGameRolesByCookie?game_biz=${GAME_BIZ}`;
const RECORD_BASE = "https://bbs-api-os.hoyolab.com/game_record/hkrpg/api";
const LEDGER_URL = "https://sg-public-api.hoyolab.com/event/srledger/month_info";
const REDEEM_URL = "https://public-operation-hkrpg.hoyoverse.com/common/apicdkey/api/webExchangeCdkeyRisk";
const GIFT_PAGE = "https://hsr.hoyoverse.com";
const CHECKIN_BASE = "https://sg-public-api.hoyolab.com/event/luna/os";
const WARP_LOGIN_URL = "https://sg-act-public-api.hoyolab.com/common/badge/v1/login/account";
const WARP_LIST_URL = "https://sg-act-public-api.hoyolab.com/event/rpg_gacha_record/five_star_list";
const APP_LOGIN_URL = "https://sg-public-api.hoyoverse.com/account/ma-passport/api/appLoginByPassword";
const VERIFY_EMAIL_URL = "https://sg-public-api.hoyoverse.com/account/ma-verifier/api/verifyActionTicketPartly";
const TOKEN_BY_STOKEN_URL = "https://sg-public-api.hoyoverse.com/account/ma-passport/token/getBySToken";

/** 自動兌換的排程要在 60 秒內跑完 兌換的請求最多等 10 秒 */
const REDEEM_TIMEOUT_MS = 10_000;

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
    // 照 genshin.py 兩個都送 絕區零只送 x-rpc-language 時很多地方回英文
    "x-rpc-lang": "zh-tw",
    "x-rpc-language": "zh-tw",
    ...extra,
  };
}

/** setCookies 只有躍遷紀錄的登入用得到 header 只有帳號密碼登入用得到 */
async function send(
  url: string,
  init: RequestInit,
  timeoutMs?: number,
  prepare: (body: string) => string = (body) => body,
): Promise<{ json: unknown; setCookies: string[]; header: (name: string) => string | null }> {
  let response: Response;
  let text: string;
  try {
    response = await externalFetch(url, { ...init, cache: "no-store" }, { timeoutMs });
    text = await response.text();
  } catch (error) {
    // 錯誤訊息可能帶著 header 裡的 cookie 只記錯誤種類
    logError("starrail", "呼叫 HoYoLAB 失敗", error, new URL(url).pathname);
    return { json: { localError: "連不上 HoYoLAB（逾時或網路錯誤），請稍後再試" }, setCookies: [], header: () => null };
  }
  const setCookies = response.headers.getSetCookie();
  const header = (name: string) => response.headers.get(name);
  try {
    return { json: JSON.parse(prepare(text)), setCookies, header };
  } catch {
    // 被擋或維護時回的是網頁 內容可能帶有帳號資料 只記狀態碼 畫面照樣說格式不同
    console.error("[starrail] HoYoLAB 的回應不是 JSON", new URL(url).pathname, `HTTP ${response.status}`);
    return { json: null, setCookies, header };
  }
}

async function call(url: string, init: RequestInit, timeoutMs?: number): Promise<unknown> {
  return (await send(url, init, timeoutMs)).json;
}

/** 戰績類的介面都是 GET 而且帶 DS */
function recordGet(cookie: string, path: string, query: Record<string, string>): Promise<unknown> {
  return call(`${RECORD_BASE}/${path}?${new URLSearchParams(query)}`, { headers: headers(cookie, { ds: generateDs() }) });
}

export async function fetchGameRoles(cookie: string): Promise<HoyolabResult<GameRole[]>> {
  return interpretWith(await call(ROLES_URL, { headers: headers(cookie) }), parseGameRoles);
}

/** 便箋的數字給排程判斷開拓力 委託只有頁面用 */
type NoteWithExpeditions = DailyNote & { expeditions: Expedition[] };

export async function fetchDailyNote(cookie: string, uid: string, region: string): Promise<HoyolabResult<NoteWithExpeditions>> {
  const json = await recordGet(cookie, "note", { server: region, role_id: uid });
  return interpretWith(json, (data) => ({ ...parseDailyNote(data), expeditions: parseExpeditions(data) }));
}

/** 角色詳情 need_wiki 跟 genshin.py 一樣帶上 */
export async function fetchCharacters(cookie: string, uid: string, region: string): Promise<HoyolabResult<CharacterList>> {
  return interpretCharacters(await recordGet(cookie, "avatar/info", { need_wiki: "true", role_id: uid, server: region }));
}

/** 戰績首頁 只取遊戲頭像 */
export async function fetchProfile(cookie: string, uid: string, region: string): Promise<HoyolabResult<Profile>> {
  return interpretWith(await recordGet(cookie, "index", { role_id: uid, server: region }), parseProfile);
}

/** 活動日曆 參數照 genshin.py calender 是 HoYoLAB 原本的拼字 */
export async function fetchActCalendar(cookie: string, uid: string, region: string): Promise<HoyolabResult<ActCalendarResult>> {
  return interpretActCalendar(await recordGet(cookie, "get_act_calender", { role_id: uid, server: region }));
}

/**
 * 開拓月曆 month 是 YYYYMM 跟 genshin.py 一樣不帶 DS
 * 沒貼 account_ 開頭的鍵時用 lt 開頭的值補上
 */
export async function fetchLedger(cookie: string, uid: string, region: string, month: string): Promise<HoyolabResult<LedgerResult>> {
  const sent = withAccountIds(cookie);
  const query = new URLSearchParams({ uid, region, month, lang: "zh-tw" });
  const json = await call(`${LEDGER_URL}?${query}`, { headers: headers(sent) });
  return explainLedgerLogin(interpretLedger(json, month), json, cookieKeys(sent));
}

/** 活動頁的請求 帶 x-rpc-device_id 會被拒絕 DS 也用不到 所以不用共用的 headers() */
function warpHeaders(cookie: string): Record<string, string> {
  return { Cookie: requestCookie(cookie), "User-Agent": USER_AGENT, "x-rpc-lang": "zh-tw", "x-rpc-language": "zh-tw" };
}

/**
 * 回傳讀紀錄要帶的 cookie 只給這一次讀取用 不存
 * 靠 cookie_token_v2 沒貼的 account_ 鍵用 lt 開頭的補
 */
export async function warpLogin(cookie: string, uid: string, region: string): Promise<HoyolabResult<string>> {
  const sent = withAccountIds(cookie);
  const body = JSON.stringify({ game_biz: GAME_BIZ, lang: "zh-tw", region, uid });
  const { json, setCookies } = await send(WARP_LOGIN_URL, { method: "POST", headers: { ...warpHeaders(sent), "Content-Type": "application/json" }, body });
  return interpretWarpLogin(json, sent, setCookies);
}

/** 一個卡池的一頁 cookie 是 warpLogin 回傳的 cursor 是 null 時讀第一頁 */
export async function fetchWarpPage(cookie: string, uid: string, region: string, gachaType: string, cursor: WarpCursor | null): Promise<HoyolabResult<WarpPage>> {
  const query = new URLSearchParams({ game_biz: GAME_BIZ, region, uid, gacha_type: gachaType, ...(cursor && { version_id: cursor.versionId, max_id: cursor.maxId }) });
  const { json } = await send(`${WARP_LIST_URL}?${query}`, { headers: warpHeaders(cookie) }, undefined, quoteBigCursors);
  return interpretWarpPage(json);
}

/** 混沌回憶 虛構敘事 末日幻影的戰績 schedule_type 1 是本期 2 是上期 */
export async function fetchEndgame(cookie: string, uid: string, region: string, mode: EndgameMode, schedule: EndgameSchedule): Promise<HoyolabResult<EndgameResult>> {
  const query = { schedule_type: schedule === "current" ? "1" : "2", need_all: "true", role_id: uid, server: region };
  return interpretEndgame(await recordGet(cookie, ENDGAME_ENDPOINTS[mode], query), mode);
}

/** 異相仲裁 schedule_type 3 一次回最近三期 照 genshin.py 與 Starward */
export async function fetchPeak(cookie: string, uid: string, region: string): Promise<HoyolabResult<PeakResult>> {
  return interpretPeak(await recordGet(cookie, "challenge_peak", { schedule_type: "3", role_id: uid, server: region }));
}

/**
 * 照 genshin.py 用 POST JSON Origin 是官方兌換頁
 * 沒貼 account_ 開頭的鍵時用 lt 開頭的補
 */
export async function redeemCode(cookie: string, uid: string, region: string, code: string): Promise<RedeemOutcome> {
  const body = { cdkey: code, device_uuid: randomUUID(), game_biz: GAME_BIZ, lang: "zh-tw", platform: "4", region, t: Math.floor(Date.now() / 1000), uid };
  const json = await call(
    REDEEM_URL,
    {
      method: "POST",
      headers: headers(withAccountIds(cookie), { Origin: GIFT_PAGE, Referer: `${GIFT_PAGE}/`, "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    },
    REDEEM_TIMEOUT_MS,
  );
  return interpretRedeem(json);
}

const checkinHeaders = (cookie: string) => headers(cookie, { "x-rpc-signgame": "hkrpg" });

export async function fetchCheckinInfo(cookie: string): Promise<HoyolabResult<CheckinInfo>> {
  const url = `${CHECKIN_BASE}/info?lang=zh-tw&act_id=${CHECKIN_ACT_ID}`;
  return interpretWith(await call(url, { headers: checkinHeaders(cookie) }), parseCheckinInfo);
}

export async function signIn(cookie: string): Promise<CheckinOutcome> {
  const json = await call(`${CHECKIN_BASE}/sign`, {
    method: "POST",
    headers: { ...checkinHeaders(cookie), "Content-Type": "application/json" },
    body: JSON.stringify({ act_id: CHECKIN_ACT_ID, lang: "zh-tw" }),
  });
  return interpretSign(json);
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
