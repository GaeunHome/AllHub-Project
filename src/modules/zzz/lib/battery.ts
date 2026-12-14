import { formatTaipeiHourMinute, formatTaipeiMonthDay, taipeiDayOffset } from "@/core/time";
import type { ZzzNote } from "./responses";

const DEFAULT_ALERT_MARGIN = 20;
/** 每 6 分鐘回 1 點 排程每兩小時一次 只保證在那個小時內 兩次之間最久將近三小時 回 30 點 */
const POINTS_BEFORE_NEXT_RUN = 30;

type Battery = Pick<ZzzNote, "battery" | "batteryMax" | "batteryRecoverSeconds">;

export function batteryThreshold(note: Battery, custom: number | null): number | null {
  if (custom !== null) return custom;
  return note.batteryMax === null ? null : Math.max(0, note.batteryMax - DEFAULT_ALERT_MARGIN);
}

/** 自然回復只到上限 門檻設得比上限高才等於關閉提醒 */
function batteryByNextRun(battery: number, max: number | null): number {
  return max === null ? battery + POINTS_BEFORE_NEXT_RUN : Math.max(battery, Math.min(max, battery + POINTS_BEFORE_NEXT_RUN));
}

/**
 * 下一次排程前會到門檻就先通知
 * 同一輪只通知一次 降到下一次排程前到不了才重設
 */
export function batteryAlertAction(note: Battery, custom: number | null, alreadyAlerted: boolean): "alert" | "reset" | "none" {
  const threshold = batteryThreshold(note, custom);
  if (note.battery === null || threshold === null) return "none";
  if (batteryByNextRun(note.battery, note.batteryMax) >= threshold) return alreadyAlerted ? "none" : "alert";
  return alreadyAlerted ? "reset" : "none";
}

/** 現在已經到門檻了沒 首頁要注意的事用 */
export function batteryAtThreshold(note: Battery, custom: number | null): boolean {
  const threshold = batteryThreshold(note, custom);
  return note.battery !== null && threshold !== null && note.battery >= threshold;
}

/**
 * 回滿的時間點 便箋可能是幾分鐘前查的 從查詢當下起算
 * 已經滿了或時間已經過了回 null
 */
export function batteryFullAt(note: Battery, fetchedAt: Date, now: Date): Date | null {
  if (note.batteryRecoverSeconds === null || note.batteryRecoverSeconds <= 0) return null;
  if (note.battery !== null && note.batteryMax !== null && note.battery >= note.batteryMax) return null;
  const fullAt = new Date(fetchedAt.getTime() + note.batteryRecoverSeconds * 1000);
  return fullAt > now ? fullAt : null;
}

/** 照台北的日曆寫今日或明日 讀不到電量時不寫 */
export function batteryFullText(note: Battery, fullAt: Date | null, now: Date): string | null {
  if (fullAt) {
    const day = taipeiDayOffset(fullAt, now);
    const time = formatTaipeiHourMinute(fullAt);
    return `${day === 0 ? "今日" : day === 1 ? "明日" : formatTaipeiMonthDay(fullAt)} ${time} 回滿`;
  }
  return note.battery === null ? null : "已全部恢復";
}

/** 進度條 超過上限也只畫滿 讀不到時是 0 */
export function percentOf(value: number | null, max: number | null): number {
  return value !== null && max ? Math.min(100, Math.round((value / max) * 100)) : 0;
}
