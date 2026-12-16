import "server-only";
import { randomUUID } from "node:crypto";
import { logError } from "@/core/errors";
import { externalFetch } from "@/core/external-url";
import { parseAgentDetail, parseAgents, type AgentList } from "./agents";
import { requestCookie, withAccountIds } from "./cookie";
import { generateDs } from "./ds";
import { appLoginDs, encryptCredential, interpretAppLogin, interpretEmailVerify, interpretTokens, passportDs, PASSPORT_APP_ID, type LoginStep, type TokenResult } from "./passport";
import { interpretRedeem, type RedeemOutcome } from "./redeem";
import { parseSignalIndex, parseSignalPools, type ChannelId, type SignalIndex, type SignalPools } from "./signals";
import {
  interpretSign,
  interpretWith,
  parseCheckinHome,
  parseCheckinInfo,
  parseGameRoles,
  parseIndex,
  parseNote,
  type CheckinInfo,
  type CheckinOutcome,
  type CheckinRewards,
  type GameRole,
  type HoyolabResult,
  type ZzzIndex,
  type ZzzNote,
} from "./responses";
import { CHECKIN_ACT_ID, CHECKIN_BASE, GIFT_PAGE, REDEEM_URL } from "./urls";
import { parseWikiPortrait, type WikiPortrait } from "./wiki";

// HoYoLAB 國際服的非官方介面 還沒用真實帳號驗證
// 改版就可能失效 呼叫端都要能處理失敗

const GAME_BIZ = "nap_global";
const ROLES_URL = `https://api-account-os.hoyolab.com/account/binding/api/getUserGameRolesByCookie?game_biz=${GAME_BIZ}`;
const RECORD_BASE = "https://sg-act-public-api.hoyolab.com/event/game_record_zzz/api/zzz";
const SIGNAL_BASE = "https://sg-act-public-api.hoyolab.com/event/nap_gacha_record/api/zzz";
const APP_LOGIN_URL = "https://sg-public-api.hoyoverse.com/account/ma-passport/api/appLoginByPassword";
const VERIFY_EMAIL_URL = "https://sg-public-api.hoyoverse.com/account/ma-verifier/api/verifyActionTicketPartly";
const TOKEN_BY_STOKEN_URL = "https://sg-public-api.hoyoverse.com/account/ma-passport/token/getBySToken";
const WIKI_URL = "https://sg-wiki-api-static.hoyolab.com/hoyowiki/zzz/wapi/entry_page";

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
    // 照 genshin.py 兩個都送 只送 x-rpc-language 時站長的帳號很多地方回英文
    "x-rpc-lang": "zh-tw",
    "x-rpc-language": "zh-tw",
    ...extra,
  };
}

/** header 只有帳號密碼登入用得到 */
async function send(url: string, init: RequestInit, timeoutMs?: number): Promise<{ json: unknown; header: (name: string) => string | null }> {
  let response: Response;
  let text: string;
  try {
    response = await externalFetch(url, { ...init, cache: "no-store" }, { timeoutMs });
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

async function call(url: string, init: RequestInit, timeoutMs?: number): Promise<unknown> {
  return (await send(url, init, timeoutMs)).json;
}

/** 戰績類的介面都是 GET 而且帶 DS */
function recordGet(cookie: string, path: string, query: Record<string, string> | URLSearchParams): Promise<unknown> {
  return call(`${RECORD_BASE}/${path}?${new URLSearchParams(query)}`, { headers: headers(cookie, { ds: generateDs() }) });
}

export async function fetchGameRoles(cookie: string): Promise<HoyolabResult<GameRole[]>> {
  return interpretWith(await call(ROLES_URL, { headers: headers(cookie) }), parseGameRoles);
}

/** 戰績首頁 遊戲頭像與基本統計 */
export async function fetchIndex(cookie: string, uid: string, region: string): Promise<HoyolabResult<ZzzIndex>> {
  return interpretWith(await recordGet(cookie, "index", { server: region, role_id: uid }), parseIndex);
}

/** 即時便箋 電量 活躍度與每週的項目 */
export async function fetchNote(cookie: string, uid: string, region: string): Promise<HoyolabResult<ZzzNote>> {
  return interpretWith(await recordGet(cookie, "note", { server: region, role_id: uid }), parseNote);
}

/** 擁有的代理人 只有清單上的基本資料 */
export async function fetchAgents(cookie: string, uid: string, region: string): Promise<HoyolabResult<AgentList>> {
  return interpretWith(await recordGet(cookie, "avatar/basic", { server: region, role_id: uid }), parseAgents);
}

/** 一次只問一個代理人 回應比較小 每個代理人各自快取 */
export async function fetchAgentDetail(cookie: string, uid: string, region: string, agentId: number): Promise<HoyolabResult<ReturnType<typeof parseAgentDetail>>> {
  const query = new URLSearchParams([
    ["id_list[]", String(agentId)],
    ["need_wiki", "true"],
    ["server", region],
    ["role_id", uid],
  ]);
  return interpretWith(await recordGet(cookie, "avatar/info", query), (data) => parseAgentDetail(data, agentId));
}

/** 調頻統計只靠 HoYoLAB 的 cookie 不帶 DS 也不用活動登入 照社群工具整理 */
function signalGet(cookie: string, path: string, uid: string, region: string, extra: Record<string, string> = {}): Promise<unknown> {
  const query = new URLSearchParams({ uid, region, lang: "zh-tw", ...extra });
  return call(`${SIGNAL_BASE}/${path}?${query}`, { headers: headers(cookie) });
}

/** 總抽數 手上的調頻券與每個頻段的已墊 */
export async function fetchSignalIndex(cookie: string, uid: string, region: string): Promise<HoyolabResult<SignalIndex>> {
  return interpretWith(await signalGet(cookie, "index", uid, region), parseSignalIndex);
}

/** versions 是 null 時問目前版本的各期 其他問那幾個版本 一次最多 8 個 */
export async function fetchSignalPools(cookie: string, uid: string, region: string, channelId: ChannelId, versions: readonly string[] | null): Promise<HoyolabResult<SignalPools>> {
  const json = versions === null
    ? await signalGet(cookie, "cur_pool_stat", uid, region, { gacha_type: String(channelId) })
    : await signalGet(cookie, "hist_pool_stat", uid, region, { gacha_type: String(channelId), vers: versions.join(",") });
  return interpretWith(json, parseSignalPools);
}

/**
 * HoYoWiki 是公開的百科 不帶 cookie 也不帶 DS
 * 沒帶 x-rpc-wiki_app 會回原神的資料
 */
export async function fetchWikiPortrait(entryId: number, skinName: string | null): Promise<HoyolabResult<WikiPortrait>> {
  const wikiHeaders = { "User-Agent": USER_AGENT, Origin: "https://wiki.hoyolab.com", Referer: "https://wiki.hoyolab.com/", "x-rpc-language": "zh-tw", "x-rpc-wiki_app": "zzz" };
  const json = await call(`${WIKI_URL}?${new URLSearchParams({ entry_page_id: String(entryId) })}`, { headers: wikiHeaders });
  return interpretWith(json, (data) => parseWikiPortrait(data, skinName));
}

const checkinHeaders = (cookie: string) => headers(cookie, { "x-rpc-signgame": "zzz" });

export async function fetchCheckinInfo(cookie: string): Promise<HoyolabResult<CheckinInfo>> {
  return interpretWith(await call(`${CHECKIN_BASE}/info?lang=zh-tw&act_id=${CHECKIN_ACT_ID}`, { headers: checkinHeaders(cookie) }), parseCheckinInfo);
}

/** 這個月每天的獎勵 */
export async function fetchCheckinHome(cookie: string): Promise<HoyolabResult<CheckinRewards>> {
  return interpretWith(await call(`${CHECKIN_BASE}/home?lang=zh-tw&act_id=${CHECKIN_ACT_ID}`, { headers: checkinHeaders(cookie) }), parseCheckinHome);
}

export async function signIn(cookie: string): Promise<CheckinOutcome> {
  const json = await call(`${CHECKIN_BASE}/sign`, {
    method: "POST",
    headers: { ...checkinHeaders(cookie), "Content-Type": "application/json" },
    body: JSON.stringify({ act_id: CHECKIN_ACT_ID, lang: "zh-tw" }),
  });
  return interpretSign(json);
}

/**
 * 照星穹鐵道的寫法 POST JSON Origin 是官方兌換頁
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
