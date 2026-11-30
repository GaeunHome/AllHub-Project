import { HOUR_MS } from "./time";

// 太久沒跑的判斷 系統狀態頁與通知站長共用 純函式

/** 排程的中文名稱與 vercel.json 排在哪幾個 UTC 小時 只能手動跑的 hours 是空的 */
export type CronPlan = { label: string; hours: readonly number[] };

/** Hobby 只保證在排定的那個小時內 前後兩次最多差將近一小時 再多留一小時才不會誤報 */
const GRACE_HOURS = 2;

/** 兩次之間最長隔幾小時 最後一條到隔天第一條也算 */
export function longestGapHours(hours: readonly number[]): number {
  const sorted = [...new Set(hours)].toSorted((a, b) => a - b);
  return Math.max(...sorted.map((hour, index) => (sorted[index + 1] ?? sorted[0] + 24) - hour));
}

function cadenceText(hours: readonly number[]): string {
  const times = new Set(hours).size;
  if (times >= 24) return "每小時一次";
  if (times === 1) return "每天一次";
  if (times === 2) return "一天兩次";
  return `一天 ${times} 次`;
}

function elapsedText(ms: number): string {
  const hours = Math.floor(ms / HOUR_MS);
  return hours < 48 ? `${hours} 小時` : `${Math.floor(hours / 24)} 天`;
}

/** 超過平常的間隔加上寬限沒跑時回傳給站長看的說明 沒有就是 null */
export function overdueNote(lastRunAt: Date, hours: readonly number[], now: Date): string | null {
  if (hours.length === 0) return null;
  const elapsed = now.getTime() - lastRunAt.getTime();
  if (elapsed <= (longestGapHours(hours) + GRACE_HOURS) * HOUR_MS) return null;
  return `已經 ${elapsedText(elapsed)}沒有執行，平常${cadenceText(hours)}`;
}
