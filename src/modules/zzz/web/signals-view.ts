import type { ChannelSummary, SRank } from "../lib/signals";

// 獨家 音擎 邦布 常駐一直有 重映與迴響沒抽過就不佔位置
const ALWAYS_SHOWN: readonly number[] = [2, 3, 5, 1];

export const hasRecords = ({ total }: ChannelSummary) => total > 0;

export const shownChannels = (summaries: readonly ChannelSummary[]) => summaries.filter((row) => ALWAYS_SHOWN.includes(row.channel.id) || hasRecords(row));

/** 沒指定時看第一個抽過的頻段 都沒抽過就是第一個 */
export function pickChannel(summaries: readonly ChannelSummary[], requested: string | string[] | undefined): ChannelSummary {
  const id = typeof requested === "string" ? Number(requested) : NaN;
  return summaries.find((row) => row.channel.id === id) ?? summaries.find(hasRecords) ?? summaries[0];
}

/** 抽數條的長度 超過保底時不超出條 */
export const percentOf = (pulls: number, hardPity: number) => `${Math.min(Math.round((pulls / hardPity) * 100), 100)}%`;

/** 跟星穹鐵道一樣 抽到保底的八成以後換顏色 提醒快到保底了 */
export const nearPity = ({ pity, channel }: ChannelSummary) => pity >= channel.hardPity * 0.8;

export const lostCount = ({ sRanks }: ChannelSummary) => sRanks.filter((rank) => rank.lost).length;

/** sRanks 已經是新到舊 同一個版本的接在一起 */
export function groupByVersion(sRanks: readonly SRank[]): { version: string | null; ranks: SRank[] }[] {
  const groups: { version: string | null; ranks: SRank[] }[] = [];
  for (const rank of sRanks) {
    const last = groups.at(-1);
    if (last && last.version === rank.version) last.ranks.push(rank);
    else groups.push({ version: rank.version, ranks: [rank] });
  }
  return groups;
}
