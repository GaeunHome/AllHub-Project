// 調頻統計 照社群工具整理 尚未用真實帳號驗證
// 官方只給 S 級與已墊幾抽 沒有 A 級 數字欄位多半是字串

import { asRecord, boolOf, createMissing, numberOf, text } from "@/core/json";

// id 是查詢用的 gacha_type 保底是遊戲規則 limited 是有 UP 的頻段 常駐與邦布不會歪
export const SIGNAL_CHANNELS = [
  { id: 2, label: "獨家頻段", hardPity: 90, limited: true },
  { id: 3, label: "音擎頻段", hardPity: 80, limited: true },
  { id: 5, label: "邦布頻段", hardPity: 80, limited: false },
  { id: 1, label: "常駐頻段", hardPity: 90, limited: false },
  { id: 102, label: "獨家重映", hardPity: 90, limited: true },
  { id: 103, label: "音擎迴響", hardPity: 80, limited: true },
] as const;

export type SignalChannel = (typeof SIGNAL_CHANNELS)[number];
export type ChannelId = SignalChannel["id"];

/** 手上的調頻券 讀不到的是 null */
export type SignalTickets = { encrypted: number | null; master: number | null; boopon: number | null };

/** pity 是最後一個 S 之後抽了幾次 remaining 是官方算的離保底 */
export type ChannelStat = { channelId: ChannelId; total: number; sCount: number; pity: number; remaining: number | null; versions: string[] };

export type SignalIndex = { currentVersion: string | null; tickets: SignalTickets; stats: ChannelStat[]; unknown: string[]; missing: string[] };

/** pulls 是這個 S 花了幾抽 order 是這個頻段的第幾抽 排新舊用 */
export type SRankRecord = { name: string; icon: string | null; pulls: number; isUp: boolean | null; order: number | null; version: string | null };

export type SignalPools = { records: SRankRecord[]; missing: string[] };

const RETURN_KEYS = ["RETURN"];
const AGENT_KEYS = ["CHARACTER", "AVATAR"];
const ENGINE_KEYS = ["WEAPON", "W_ENGINE", "WENGINE"];
const has = (raw: string, keys: readonly string[]) => keys.some((key) => raw.includes(key));

/** 只確定獨家與常駐的字串 其他照關鍵字 重映與迴響也含角色與音擎 所以先看 */
export function channelIdOf(type: string): ChannelId | null {
  const raw = type.toUpperCase();
  if (has(raw, RETURN_KEYS)) return has(raw, ENGINE_KEYS) ? 103 : has(raw, AGENT_KEYS) ? 102 : null;
  if (has(raw, AGENT_KEYS)) return 2;
  if (has(raw, ENGINE_KEYS)) return 3;
  if (raw.includes("BANGBOO")) return 5;
  if (raw.includes("PERMANENT") || raw.includes("STANDARD")) return 1;
  return null;
}

/** 加密母帶的類型也含 MASTER_TAPE 要先認 菲林不列 */
function ticketsOf(list: unknown[]): SignalTickets {
  const tickets: SignalTickets = { encrypted: null, master: null, boopon: null };
  for (const value of list) {
    const ticket = asRecord(value);
    const type = (text(ticket?.ticket_type) ?? "").toUpperCase();
    const count = numberOf(ticket?.ticket_cnt);
    if (type.includes("ENCRYPTED")) tickets.encrypted = count;
    else if (type.includes("MASTER_TAPE")) tickets.master = count;
    else if (type.includes("BOOPON")) tickets.boopon = count;
  }
  return tickets;
}

/** 少了必要欄位的一筆略過 認不得的類型只記值 */
export function parseSignalIndex(data: unknown): SignalIndex {
  const missing = createMissing();
  const unknown = new Set<string>();
  const root = asRecord(data);
  const tickets = Array.isArray(root?.cur_tickets) ? ticketsOf(root.cur_tickets) : (missing.add("cur_tickets"), ticketsOf([]));
  const stats = missing.list(root, "type_stats", "type_stats").flatMap((value): ChannelStat[] => {
    const stat = asRecord(value);
    const type = missing.need(text(stat?.gacha_type), "type_stats[].gacha_type");
    if (type === null) return [];
    const channelId = channelIdOf(type);
    if (channelId === null) {
      unknown.add(type);
      return [];
    }
    const total = missing.need(numberOf(stat?.total_count), "type_stats[].total_count");
    const sCount = missing.need(numberOf(stat?.s_count), "type_stats[].s_count");
    const pity = missing.need(numberOf(stat?.next_s_cur_times), "type_stats[].next_s_cur_times");
    if (total === null || sCount === null || pity === null) return [];
    const remaining = missing.need(numberOf(stat?.new_s_max_times), "type_stats[].new_s_max_times");
    const versions = missing.list(stat, "has_data_vers", "type_stats[].has_data_vers").flatMap((version) => text(version) ?? []);
    return [{ channelId, total, sCount, pity, remaining, versions }];
  });
  return { currentVersion: missing.need(text(root?.cur_ver), "cur_ver"), tickets, stats, unknown: [...unknown], missing: missing.sorted() };
}

/** cur_pool_stat 與 hist_pool_stat 同一種格式 一期或一個版本一筆 */
export function parseSignalPools(data: unknown): SignalPools {
  const missing = createMissing();
  const records = missing.list(asRecord(data), "list", "list").flatMap((value) => {
    const pool = asRecord(value);
    const version = missing.need(text(pool?.version), "list[].version");
    return missing.list(pool, "cur_records", "list[].cur_records").flatMap((item): SRankRecord[] => {
      const row = asRecord(item);
      const name = missing.need(text(row?.name), "list[].cur_records[].name");
      const pulls = missing.need(numberOf(row?.count), "list[].cur_records[].count");
      if (name === null || pulls === null) return [];
      return [{ name, icon: text(row?.icon), pulls, isUp: missing.need(boolOf(row?.is_up), "list[].cur_records[].is_up"), order: numberOf(row?.sort), version }];
    });
  });
  return { records, missing: missing.sorted() };
}

export type SRank = {
  name: string;
  /** 官方的圖片網址 畫面用之前要經 externalAssetUrl */
  icon: string | null;
  pulls: number;
  /** 有 UP 的頻段抽到不是 UP 的 */
  lost: boolean;
  version: string | null;
};

export type ChannelSummary = {
  channel: SignalChannel;
  total: number;
  pity: number;
  remaining: number;
  /** 官方算的 S 數 */
  sCount: number;
  /** 新的在前 */
  sRanks: SRank[];
  /** 官方說有 列不出來的 常駐目前版本的 S 沒有端點回 */
  unlisted: number;
  /** 每個 S 平均花幾抽 四捨五入 */
  average: number | null;
};

const newestFirst = (a: SRankRecord, b: SRankRecord) => (b.order ?? -1) - (a.order ?? -1);

/** 平均用官方的總抽數算 列不出來的 S 也算得到 */
export function summarizeChannel(channel: SignalChannel, stat: ChannelStat, records: readonly SRankRecord[]): ChannelSummary {
  const sRanks = [...records].sort(newestFirst).map(({ name, icon, pulls, isUp, version }) => ({ name, icon, pulls, lost: channel.limited && isUp === false, version }));
  return {
    channel,
    total: stat.total,
    pity: stat.pity,
    remaining: stat.remaining ?? Math.max(channel.hardPity - stat.pity, 0),
    sCount: stat.sCount,
    sRanks,
    unlisted: Math.max(stat.sCount - sRanks.length, 0),
    average: stat.sCount > 0 ? Math.round((stat.total - stat.pity) / stat.sCount) : null,
  };
}
