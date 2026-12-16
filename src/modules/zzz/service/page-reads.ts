import "server-only";
import { logMissing } from "@/core/json";
import type { AgentDetail, AgentSummary } from "../lib/agents";
import { canRefresh } from "../lib/cookie";
import { fetchAgentDetail, fetchAgents, fetchCheckinHome, fetchCheckinInfo, fetchIndex, fetchNote, fetchWikiPortrait } from "../lib/hoyolab";
import type { CheckinInfo, CheckinRewards, HoyolabResult, ZzzIndex, ZzzNote } from "../lib/responses";
import { isLoginExpired } from "../lib/retcodes";
import type { ZzzAccount } from "../data/schema";
import { pageAccount } from "./accounts";

// 頁面向 HoYoLAB 讀的資料 只讀不寫 cached.ts 包上快取 失效標記由頁面在回應後寫回

/**
 * 讀不到時只在那一塊寫原因
 * loginExpired 是登入過期但有 stoken 頁面在回應後換新 這一塊請使用者重新整理
 */
export type PageFailure = { ok: false; message: string; loginExpired: boolean };

const REFRESHING = "HoYoLAB 的登入過期了，正在自動換新，過幾秒重新整理就好";

/** 有 stoken 時不標失效 改成在回應後換新 */
export function failure(result: Extract<HoyolabResult<unknown>, { ok: false }>, cookie: string): PageFailure {
  const loginExpired = isLoginExpired(result) && canRefresh(cookie);
  return { ok: false, message: loginExpired ? REFRESHING : result.message, loginExpired };
}

type Index = Omit<ZzzIndex, "missing">;

/** 認不得的屬性 職業或便箋的狀態只記值 */
function logUnknown(what: string, accountId: number, unknown: string[] | undefined): void {
  if (unknown?.length) console.warn(`[zzz] ${what}有認不得的值`, accountId, unknown.join(", "));
}

/** 讀得到時帶查詢的時間 */
type Fetched<T> = ({ ok: true; fetchedAt: Date } & T) | PageFailure;

/**
 * 向 HoYoLAB 讀資料共用的讀法
 * 回應原文可能帶有帳號資料 log 只記 retcode 與缺少的欄位名稱
 */
async function readRecord<T extends { missing: string[]; unknown?: string[] }>(
  userId: string,
  accountId: number,
  what: string,
  request: (cookie: string, account: ZzzAccount) => Promise<HoyolabResult<T>>,
): Promise<Fetched<{ data: T }>> {
  const target = await pageAccount(userId, accountId);
  if (!target.ok) return { ok: false, message: target.message, loginExpired: false };
  const result = await request(target.cookie, target.account);
  const fetchedAt = new Date();
  if (!result.ok) {
    console.error(`[zzz] 讀取${what}失敗`, accountId, `retcode ${result.retcode}`);
    return failure(result, target.cookie);
  }
  logMissing("zzz", what, result.data.missing, accountId);
  logUnknown(what, accountId, result.data.unknown);
  return { ok: true, data: result.data, fetchedAt };
}

/** 戰績首頁 帳號的 cookie 失效標記不看它 */
export type IndexFetch = Fetched<{ index: Index }>;

export async function indexFor(userId: string, accountId: number): Promise<IndexFetch> {
  const read = await readRecord(userId, accountId, "戰績首頁", (cookie, account) => fetchIndex(cookie, account.uid, account.region));
  if (!read.ok) return read;
  const { avatar, activeDays, agents, bangboos, achievements, reputation } = read.data;
  return { ok: true, index: { avatar, activeDays, agents, bangboos, achievements, reputation }, fetchedAt: read.fetchedAt };
}

/**
 * 即時便箋 fetchedAt 是查詢的時間 快取最多 5 分鐘 回滿時間從這裡算
 * cookie 失效標記看它 所以帶 cookieInvalid
 */
export type NoteFetch = { ok: true; note: ZzzNote; fetchedAt: Date; cookieInvalid: false } | (PageFailure & { cookieInvalid: boolean });

export async function noteFor(userId: string, accountId: number): Promise<NoteFetch> {
  const target = await pageAccount(userId, accountId);
  if (!target.ok) return { ...target, loginExpired: false };
  const result = await fetchNote(target.cookie, target.account.uid, target.account.region);
  const fetchedAt = new Date();
  if (!result.ok) {
    console.error("[zzz] 讀取即時便箋失敗", accountId, `retcode ${result.retcode}`);
    const failed = failure(result, target.cookie);
    return { ...failed, cookieInvalid: !failed.loginExpired && result.cookieInvalid };
  }
  logMissing("zzz", "即時便箋", result.data.missing, accountId);
  logUnknown("即時便箋", accountId, result.data.unknown);
  return { ok: true, note: result.data, fetchedAt, cookieInvalid: false };
}

export type CheckinFetch = Fetched<{ info: CheckinInfo }>;

/** 今天簽了沒與本月累計 */
export async function checkinFor(userId: string, accountId: number): Promise<CheckinFetch> {
  const read = await readRecord(userId, accountId, "簽到狀態", async (cookie) => {
    const result = await fetchCheckinInfo(cookie);
    return result.ok ? { ok: true, data: { ...result.data, missing: [] } } : result;
  });
  return read.ok ? { ok: true, info: { isSigned: read.data.isSigned, totalSignDay: read.data.totalSignDay }, fetchedAt: read.fetchedAt } : read;
}

export type RewardsFetch = Fetched<{ rewards: Omit<CheckinRewards, "missing"> }>;

/** 這個月每天的簽到獎勵 */
export async function rewardsFor(userId: string, accountId: number): Promise<RewardsFetch> {
  const read = await readRecord(userId, accountId, "簽到獎勵", (cookie) => fetchCheckinHome(cookie));
  return read.ok ? { ok: true, rewards: { month: read.data.month, awards: read.data.awards }, fetchedAt: read.fetchedAt } : read;
}

export type AgentsFetch = Fetched<{ agents: AgentSummary[] }>;

export async function agentsFor(userId: string, accountId: number): Promise<AgentsFetch> {
  const read = await readRecord(userId, accountId, "代理人", (cookie, account) => fetchAgents(cookie, account.uid, account.region));
  return read.ok ? { ok: true, agents: read.data.agents, fetchedAt: read.fetchedAt } : read;
}

/** agent 是 null 代表沒擁有這個代理人 */
export type AgentFetch = Fetched<{ agent: AgentDetail | null }>;

export async function agentFor(userId: string, accountId: number, agentId: number): Promise<AgentFetch> {
  const read = await readRecord(userId, accountId, "代理人詳情", (cookie, account) => fetchAgentDetail(cookie, account.uid, account.region, agentId));
  return read.ok ? { ok: true, agent: read.data.agent, fetchedAt: read.fetchedAt } : read;
}

/**
 * 百科的全身立繪 公開資料不用帳號 讀不到或沒有立繪回 null 畫面退回戰績的胸像
 * ok 是 false 的不要快取太久 幾分鐘後再試
 */
export async function wikiPortraitFor(entryId: number, skinName: string | null): Promise<{ ok: boolean; portrait: string | null }> {
  const result = await fetchWikiPortrait(entryId, skinName);
  if (!result.ok) {
    console.error("[zzz] 讀取百科的立繪失敗", entryId, `retcode ${result.retcode}`);
    return { ok: false, portrait: null };
  }
  logMissing("zzz", "百科的立繪", result.data.missing, entryId);
  return { ok: true, portrait: result.data.portrait };
}
