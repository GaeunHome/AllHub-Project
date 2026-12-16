import "server-only";
import { logMissing } from "@/core/json";
import { reportService } from "@/core/status";
import { fetchSignalIndex, fetchSignalPools } from "../lib/hoyolab";
import type { HoyolabResult } from "../lib/responses";
import { DAILY_LIMIT, DATA_NOT_PUBLIC, GEETEST } from "../lib/retcodes";
import { SIGNAL_CHANNELS, summarizeChannel, type ChannelStat, type ChannelSummary, type SignalTickets, type SRankRecord } from "../lib/signals";
import type { ZzzAccount } from "../data/schema";
import { pageAccount } from "./accounts";
import { failure, type PageFailure } from "./page-reads";

// 調頻紀錄打開頁面時才向 HoYoLAB 讀 不存資料庫 cached.ts 包上快取

/** 一個一個問 不要一次全部送出去 */
const REQUEST_GAP_MS = 200;
/** 以前的版本一次最多問 8 個 */
const HISTORY_BATCH = 8;
/** 回應不對時也不能一直問下去 正常是六個頻段各兩三次 */
const MAX_REQUESTS = 40;
/** 這幾個是那個帳號自己的狀況 HoYoLAB 本身沒事 */
const ACCOUNT_RETCODES: readonly (number | null)[] = [DATA_NOT_PUBLIC, DAILY_LIMIT, ...GEETEST];
/** 快取裡的結果不是這次讀到的 超過這個時間就不回報 */
const FRESH_READ_MS = 30_000;
const NOT_FINISHED = { ok: false, message: "調頻紀錄暫時無法讀取", loginExpired: false, serviceDown: true } as const;

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Sleep = typeof realSleep;

/**
 * serviceDown 是 HoYoLAB 那邊出問題 使用者自己的不算
 * readAt 是真的向 HoYoLAB 讀的時間
 */
export type SignalsFetch = SignalsResult & { readAt: number };
type SignalsResult = { ok: true; tickets: SignalTickets; summaries: ChannelSummary[] } | (PageFailure & { serviceDown: boolean });

/** 有抽過的頻段 目前版本問一次 以前的版本照順序分批 */
type Plan = { stat: ChannelStat; versions: readonly string[] | null };

function planOf(stats: readonly ChannelStat[], currentVersion: string | null): Plan[] {
  return stats
    .filter((stat) => stat.total > 0)
    .flatMap((stat) => {
      const past = stat.versions.filter((version) => version !== currentVersion);
      const batches = Array.from({ length: Math.ceil(past.length / HISTORY_BATCH) }, (_, i) => past.slice(i * HISTORY_BATCH, (i + 1) * HISTORY_BATCH));
      return [{ stat, versions: null }, ...batches.map((versions) => ({ stat, versions }))];
    });
}

/** cookie 是存著的那一份 有 stoken 時頁面在回應後換新 */
const failed = (result: Extract<HoyolabResult<unknown>, { ok: false }>, cookie: string): SignalsResult => ({
  ...failure(result, cookie),
  serviceDown: !result.cookieInvalid && !ACCOUNT_RETCODES.includes(result.retcode),
});

/** 回應原文可能帶有帳號資料 log 只記 retcode 缺少的欄位名稱與認不得的類型 */
async function readSignals(userId: string, accountId: number, sleep: Sleep): Promise<SignalsResult> {
  const target = await pageAccount(userId, accountId);
  if (!target.ok) return { ok: false, message: target.message, loginExpired: false, serviceDown: false };
  const { account, cookie } = target;
  const index = await fetchSignalIndex(cookie, account.uid, account.region);
  if (!index.ok) {
    console.error("[zzz] 讀取調頻紀錄失敗", accountId, `retcode ${index.retcode}`);
    return failed(index, cookie);
  }
  logMissing("zzz", "調頻紀錄", index.data.missing, accountId);
  if (index.data.unknown.length > 0) console.warn("[zzz] 調頻紀錄有認不得的值", accountId, index.data.unknown.join(", "));

  const plan = planOf(index.data.stats, index.data.currentVersion);
  if (plan.length > MAX_REQUESTS) {
    console.error("[zzz] 調頻紀錄的版本太多", accountId, plan.length);
    return NOT_FINISHED;
  }
  const records = await recordsOf(account, cookie, plan, sleep);
  if (!records.ok) return failed(records, cookie);
  const summaries = SIGNAL_CHANNELS.map((channel) => {
    const stat = index.data.stats.find((row) => row.channelId === channel.id) ?? { channelId: channel.id, total: 0, sCount: 0, pity: 0, remaining: null, versions: [] };
    return summarizeChannel(channel, stat, records.data.get(channel.id) ?? []);
  });
  return { ok: true, tickets: index.data.tickets, summaries };
}

/** 中途一個失敗就整次算失敗 不顯示算到一半的數字 */
async function recordsOf(account: ZzzAccount, cookie: string, plan: readonly Plan[], sleep: Sleep): Promise<HoyolabResult<Map<number, SRankRecord[]>>> {
  const byChannel = new Map<number, SRankRecord[]>();
  for (const { stat, versions } of plan) {
    await sleep(REQUEST_GAP_MS);
    const result = await fetchSignalPools(cookie, account.uid, account.region, stat.channelId, versions);
    if (!result.ok) {
      console.error("[zzz] 讀取調頻紀錄失敗", account.id, stat.channelId, `retcode ${result.retcode}`);
      return result;
    }
    logMissing("zzz", "調頻紀錄", result.data.missing, account.id);
    byChannel.set(stat.channelId, [...(byChannel.get(stat.channelId) ?? []), ...result.data.records]);
  }
  return { ok: true, data: byChannel };
}

/** 別人的帳號當作不存在 讀不到不動帳號的 cookie 失效標記 */
export async function signalsFor(userId: string, accountId: number, sleep: Sleep = realSleep): Promise<SignalsFetch> {
  return { ...(await readSignals(userId, accountId, sleep)), readAt: Date.now() };
}

/**
 * 快取函式裡不能寫 由頁面在回應送出後回報
 * 快取裡舊的成功不算 不然會蓋掉別人剛記下的問題
 */
export async function reportSignals(read: SignalsFetch, now = Date.now()): Promise<void> {
  if (now - read.readAt > FRESH_READ_MS) return;
  if (read.ok) await reportService("zzz:signals", null);
  else if (read.serviceDown) await reportService("zzz:signals", read.message);
}
