import { addDaysToKey, daysBetweenKeys, isRealDateKey, taipeiDateKey, weekdayNameOfKey, weekdayOfKey } from "@/core/time";
import type { MonthKey } from "./month";

/** 台北時間的 YYYY-MM-DD 字串 跟資料庫的 date 欄位與日期輸入框同一種格式 */
export type DateKey = string;

// 更早的日期多半是打錯 資料庫也有同樣的 check
export const MIN_DATE: DateKey = "2000-01-01";

// 伺服器是 UTC 晚上八點後會差一天 所以今天用台北時間算
export const taipeiToday: (now: Date) => DateKey = taipeiDateKey;

export function lastDayOfMonth(month: MonthKey): number {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

/** 擋掉格式錯 早於 MIN_DATE 以及 2 月 30 日這種不存在的日期 */
export function parseDate(raw: unknown): DateKey | null {
  return typeof raw === "string" && isRealDateKey(raw) && raw >= MIN_DATE ? raw : null;
}

/** 月日加上括號裡的星期 */
export function formatDay(date: DateKey): string {
  const [, month, day] = date.split("-").map(Number);
  return `${month} 月 ${day} 日（${weekdayNameOfKey(date)}）`;
}

/** 跟 reference 不同年時寫出年份 才不會看錯是哪一年 */
export function formatMonthDay(date: DateKey, reference?: DateKey): string {
  const [year, month, day] = date.split("-").map(Number);
  const sameYear = reference === undefined || reference.slice(0, 4) === date.slice(0, 4);
  return `${sameYear ? "" : `${year} 年 `}${month} 月 ${day} 日`;
}

// 日曆運算只有 core/time 一份 理財沿用原本的名稱
export const addDays: (date: DateKey, days: number) => DateKey = addDaysToKey;
export const daysBetween: (from: DateKey, to: DateKey) => number = daysBetweenKeys;
export const weekdayOfDate: (date: DateKey) => number = weekdayOfKey;

/** 最晚的那一個 都沒有是 null 日期與月份的字串比大小就是比先後 */
export function latestOf<T extends string>(values: readonly (T | null | undefined)[]): T | null {
  return values.reduce<T | null>((latest, value) => (typeof value === "string" && (latest === null || value > latest) ? value : latest), null);
}

/** 最早的那一個 都沒有是 null */
export function earliestOf<T extends string>(values: readonly (T | null | undefined)[]): T | null {
  return values.reduce<T | null>((earliest, value) => (typeof value === "string" && (earliest === null || value < earliest) ? value : earliest), null);
}

/** 超過這麼多天以後的月日 看起來像是最近已經過去的那一天 */
const HALF_YEAR_DAYS = 183;

/**
 * 到期與截止的短寫法 例如 10/20 給了今天時才會寫年份 例如 2027/7/1
 * 半年內的只寫月日不會搞混 超過半年的未來與跟今天不同年的過去才寫
 */
export function formatSlashDate(date: DateKey, today?: DateKey): string {
  const [year, month, day] = date.split("-").map(Number);
  const withYear = today !== undefined && (date > today ? daysBetweenKeys(today, date) > HALF_YEAR_DAYS : date.slice(0, 4) !== today.slice(0, 4));
  return `${withYear ? `${year}/` : ""}${month}/${day}`;
}

/** 紀錄頁表格的日期欄 月/日後面接星期幾 一欄放得下 */
export function formatSlashDay(date: DateKey): string {
  return `${formatSlashDate(date)}（${weekdayNameOfKey(date)}）`;
}

/** overdue 已經過了 today 是今天 upcoming 還沒到 */
export type DueStatus = "overdue" | "today" | "upcoming";

/** 待處理與信用卡帳單共用 同一個日期不會一邊算逾期一邊算今天 */
export function dueStatus(date: DateKey, today: DateKey): DueStatus {
  return date < today ? "overdue" : date === today ? "today" : "upcoming";
}

/** 到期的相對寫法 例如 今天 還有 5 天 逾期 2 天 */
export function dueText(daysLeft: number): string {
  if (daysLeft === 0) return "今天";
  return daysLeft > 0 ? `還有 ${daysLeft} 天` : `逾期 ${-daysLeft} 天`;
}
