import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { listAccountViews, type ZzzAccountView } from "./accounts";
import { recentRedeems, type TriedCode } from "./auto-redeem";
import { zzzTags } from "./cache-tags";
import { agentFor, agentsFor, checkinFor, indexFor, noteFor, rewardsFor, wikiPortraitFor, type AgentFetch, type AgentsFetch, type CheckinFetch, type IndexFetch, type NoteFetch, type RewardsFetch } from "./page-reads";
import { signalsFor, type SignalsFetch } from "./signals";

// 只給頁面用 寫入流程與排程要讀最新資料 直接用 service 的其他檔
// userId 是登入者也是快取 key 別人的帳號 id 當作不存在 cookie 在函式裡才解密 不進 key 也不進回傳值

export async function cachedAccounts(userId: string): Promise<ZzzAccountView[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(zzzTags.accounts);
  return listAccountViews(userId);
}

/** 戰績首頁 讀不到時只快取幾分鐘 到 HoYoLAB 打開設定後很快就看得到 */
export async function cachedIndex(userId: string, accountId: number): Promise<IndexFetch> {
  "use cache: remote";
  // 讀了帳號的 cookie 與 UID 重新連結或換新時跟著重查
  cacheTag(zzzTags.accounts);
  const result = await indexFor(userId, accountId);
  if (result.ok) cacheLife("hoyolab");
  else cacheLife("external");
  return result;
}

/** 即時便箋會跟著玩遊戲變 一律 5 分鐘 */
export async function cachedNote(userId: string, accountId: number): Promise<NoteFetch> {
  "use cache: remote";
  cacheLife("external");
  cacheTag(zzzTags.accounts);
  return noteFor(userId, accountId);
}

/** 今天簽了沒 簽到後由寫入點讓 checkin 的 tag 失效 */
export async function cachedCheckin(userId: string, accountId: number): Promise<CheckinFetch> {
  "use cache: remote";
  cacheLife("external");
  cacheTag(zzzTags.accounts, zzzTags.checkin);
  return checkinFor(userId, accountId);
}

/** 這個月的簽到獎勵 一個月才換一次 */
export async function cachedRewards(userId: string, accountId: number): Promise<RewardsFetch> {
  "use cache: remote";
  cacheTag(zzzTags.accounts);
  const result = await rewardsFor(userId, accountId);
  if (result.ok) cacheLife("hoyolab");
  else cacheLife("external");
  return result;
}

export async function cachedAgents(userId: string, accountId: number): Promise<AgentsFetch> {
  "use cache: remote";
  cacheTag(zzzTags.accounts);
  const result = await agentsFor(userId, accountId);
  if (result.ok) cacheLife("hoyolab");
  else cacheLife("external");
  return result;
}

/** 代理人詳情 每個代理人各自一份 agentId 已經在頁面驗過是正整數 */
export async function cachedAgent(userId: string, accountId: number, agentId: number): Promise<AgentFetch> {
  "use cache: remote";
  cacheTag(zzzTags.accounts);
  const result = await agentFor(userId, accountId, agentId);
  if (result.ok) cacheLife("hoyolab");
  else cacheLife("external");
  return result;
}

/** 調頻紀錄不存資料庫 頁面與絕區零頁的摘要共用一份 */
export async function cachedSignals(userId: string, accountId: number): Promise<SignalsFetch> {
  "use cache: remote";
  cacheTag(zzzTags.accounts);
  const result = await signalsFor(userId, accountId);
  if (result.ok) cacheLife("hoyolab");
  else cacheLife("external");
  return result;
}

/**
 * 百科的全身立繪 公開資料不依附帳號 參數只有百科頁與造型 每個代理人一份
 * 找到才放久 讀不到或還沒上傳的幾分鐘後再試
 */
export async function cachedWikiPortrait(entryId: number, skinName: string | null): Promise<string | null> {
  "use cache: remote";
  cacheTag(zzzTags.external);
  const result = await wikiPortraitFor(entryId, skinName);
  if (result.portrait) cacheLife("wiki");
  else cacheLife("external");
  return result.portrait;
}

/** 自動兌換試過的碼 排程寫入後讓它失效 */
export async function cachedRedeemHistory(userId: string, accountId: number): Promise<TriedCode[]> {
  "use cache: remote";
  cacheLife("db");
  // 要 join 帳號表才知道是不是自己的 移除帳號時跟著重查
  cacheTag(zzzTags.accounts, zzzTags.redeemCodes);
  return recentRedeems(userId, accountId);
}
