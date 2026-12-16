import type { LogLevel } from "../db/schema";
import { errorKind } from "../errors";

export type LogEntry = { level: LogLevel; scope: string; message: string };

export const MAX_LOG_MESSAGE = 500;

/** 寫入 log 本身失敗時用這個 scope 印 這種不記 不然寫不進去會一直重寫 */
export const LOGS_SCOPE = "logs";

// 開發時 Next 把瀏覽器的 console 轉印到伺服器 內容什麼都可能有
const SKIPPED_SCOPES = new Set([LOGS_SCOPE, "browser"]);

// 專案的 log 都是 [模組 id] 開頭 Next 自己印的沒有 可能帶網址與堆疊
const PREFIX = /^\[([a-z0-9][a-z0-9:-]{0,31})\] ?/;

/** Error 只寫種類 錯誤訊息可能帶網址 cookie 或回應原文 物件不知道裡面有什麼 不寫 */
function partOf(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || value === null) return String(value);
  if (value instanceof Error) return errorKind(value);
  return null;
}

/** 不用記的回 null 訊息去掉前綴 最長 500 字 */
export function logEntryOf(level: LogLevel, args: readonly unknown[]): LogEntry | null {
  const [first, ...rest] = args;
  if (typeof first !== "string") return null;
  const match = PREFIX.exec(first);
  if (!match || SKIPPED_SCOPES.has(match[1])) return null;
  const parts = [first.slice(match[0].length), ...rest.map(partOf)].filter((part): part is string => part !== null && part !== "");
  return { level, scope: match[1], message: Array.from(parts.join(" ")).slice(0, MAX_LOG_MESSAGE).join("") };
}
