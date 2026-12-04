// 韓文學習的規則 伺服器與畫面共用

import { addDaysToKey } from "@/core/time";

/** 每日新單字的選項 存在 korean_settings 資料庫有 check */
export const DAILY_NEW_OPTIONS = [5, 10, 15] as const;
export type DailyNew = (typeof DAILY_NEW_OPTIONS)[number];
export const DEFAULT_DAILY_NEW: DailyNew = 10;

export function parseDailyNew(value: string | null): DailyNew | null {
  const n = Number(value);
  return (DAILY_NEW_OPTIONS as readonly number[]).includes(n) ? (n as DailyNew) : null;
}

/** 每天的學習量留多久 不加排程 同步時順便刪自己的 */
export const DAY_RETENTION_DAYS = 400;

/** 一次同步最多幾題 瀏覽器累積到這麼多就先送 */
export const SYNC_MAX_ANSWERS = 500;
export const SYNC_FLUSH_AT = 50;
/** 一次同步最多幾筆課的分數 進度表的 item id 資料庫限 60 字 */
export const SYNC_MAX_PROGRESS = 100;
export const PROGRESS_ITEM_MAX_LENGTH = 60;
/** 作答時間只收現在往前 14 天到往後 5 分鐘 時鐘差太多的那一題丟掉 */
export const ANSWER_MAX_AGE_MS = 14 * 86_400_000;
export const ANSWER_MAX_AHEAD_MS = 5 * 60_000;

/** 卡片 id 的上限 資料庫有 check */
export const CARD_ID_MAX_LENGTH = 40;
export const CARD_ID_PATTERN = /^w:(?:\d{1,12}|x[0-9a-f]{10})$/;

/** 額外再學的新單字 今天的量做完時給 */
export const EXTRA_NEW = 5;

/** 估時間 複習一張大約 8 秒 新單字要過幾個步驟大約 30 秒 */
export function estimateMinutes(due: number, fresh: number): number {
  if (due + fresh === 0) return 0;
  return Math.max(1, Math.round((due * 8 + fresh * 30) / 60));
}

/**
 * 連續天數 那一天至少複習一張就算 照日期由舊到新傳進來
 * 比最後一次早的日子不改連續天數 那是另一台裝置晚送的
 */
export type Streak = { days: number; best: number; last: string | null };

export function extendStreak(streak: Streak, day: string): Streak {
  if (streak.last !== null && day <= streak.last) return streak;
  const days = streak.last !== null && addDaysToKey(day, -1) === streak.last ? streak.days + 1 : 1;
  return { days, best: Math.max(streak.best, days), last: day };
}

/** 顯示時用今天判斷 最後一次是今天或昨天才算還在連續 */
export function liveStreak(streak: Streak, today: string): number {
  return streak.last === today || streak.last === addDaysToKey(today, -1) ? streak.days : 0;
}
