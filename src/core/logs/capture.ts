import { errorKind } from "../errors";
import { LOGS_SCOPE, logEntryOf, type LogEntry } from "./entry";
import type { LogLevel } from "../db/schema";

/** 一個實例每分鐘最多寫這麼多次 迴圈裡出錯時才不會把資料庫灌滿 多的照樣印 */
export const WRITES_PER_MINUTE = 100;

type CaptureOptions = {
  write: (entry: LogEntry) => Promise<void>;
  /** 請求裡交給 after() 沒有請求時直接送出去 */
  schedule: (task: () => Promise<void>) => void;
  now?: () => number;
  /** 寫不進去時印一行 預設是包過的 console.error 開頭是 [logs] 所以不會再寫 */
  report?: (...args: unknown[]) => void;
};

export type LogCapture = (level: LogLevel, args: readonly unknown[]) => void;

export function createLogCapture({ write, schedule, now = Date.now, report = (...args) => console.error(...args) }: CaptureOptions): LogCapture {
  let minute = -1;
  let used = 0;
  return (level, args) => {
    const entry = logEntryOf(level, args);
    if (!entry) return;
    const current = Math.floor(now() / 60_000);
    if (current !== minute) [minute, used] = [current, 0];
    if (used >= WRITES_PER_MINUTE) return;
    used++;
    schedule(() => write(entry).catch((error: unknown) => report(`[${LOGS_SCOPE}] 寫入錯誤與警告紀錄失敗`, errorKind(error))));
  };
}

type ConsoleLike = { error: (...args: unknown[]) => void; warn: (...args: unknown[]) => void };

/** 照原樣印出 再另外存一份 存的時候出錯也不能影響原本的程式 */
export function wrapConsole(target: ConsoleLike, capture: LogCapture): void {
  for (const level of ["error", "warn"] as const) {
    const original = target[level].bind(target);
    target[level] = (...args: unknown[]) => {
      original(...args);
      try {
        capture(level, args);
      } catch {
        // 存不了就算了 原本的 log 已經印出來
      }
    };
  }
}
