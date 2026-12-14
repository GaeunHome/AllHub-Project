import type { CheckinAward, CheckinInfo } from "./responses";

export type RewardCell = CheckinAward & { day: number; claimed: boolean; today: boolean };

/**
 * 第幾格就是本月第幾次簽到 已簽的格子領過了
 * 今天還沒簽時下一格是今天 簽過了是最後領的那一格
 */
export function rewardCells(awards: CheckinAward[], info: CheckinInfo | null): RewardCell[] {
  const total = info?.totalSignDay ?? null;
  const todayIndex = total === null || info?.isSigned === null ? -1 : info?.isSigned ? total - 1 : total;
  return awards.map((award, index) => ({ ...award, day: index + 1, claimed: total !== null && index < total, today: index === todayIndex }));
}
