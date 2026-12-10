import "server-only";
import dc from "node:diagnostics_channel";

// 量資料庫哪裡慢 連線 查詢還是等連線池 只記耗時 指令與資料表 不記 SQL 與參數
// postgres 套件在有人訂閱時才把這些送到診斷頻道 沒訂閱時不花成本

/** 從排隊到拿到結果超過這麼久的查詢另外記一行 */
export const SLOW_QUERY_MS = 300;
/** 等連線池超過這麼久記一行 代表同時的查詢比連線多 */
export const SLOW_LEASE_MS = 100;
/** 每幾個查詢記一行摘要 看得出平常一個查詢要多久 */
export const SUMMARY_EVERY = 200;

type QueryContext = { query?: string; queued?: number; sent?: number; complete?: number; error?: unknown };
type ConnectContext = { error?: unknown };
type PoolMessage = { event?: string; waited?: number };

const TABLE_PATTERN = /\b(?:from|into|update|join)\s+"([a-z0-9_]+)"/i;

/** 只留指令與第一個資料表 例如 select core_users 參數與條件都不留 */
export function queryLabel(query: string | undefined): string {
  const command = /^\s*(\w+)/.exec(query ?? "")?.[1]?.toLowerCase() ?? "query";
  const table = TABLE_PATTERN.exec(query ?? "")?.[1];
  return table ? `${command} ${table}` : command;
}

/** sorted 要先由小到大排好 */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

const ms = (value: number) => `${Math.round(value)}ms`;

/** 送出到收完結果的時間 一個查詢至少一個來回 */
export function summaryLine(durations: readonly number[]): string {
  const sorted = durations.toSorted((a, b) => a - b);
  return `[db] 最近 ${sorted.length} 個查詢 中位數 ${ms(percentile(sorted, 50))} p95 ${ms(percentile(sorted, 95))} 最久 ${ms(sorted.at(-1) ?? 0)}`;
}

/** 一個 process 呼叫一次 db() 建立連線池時順便訂閱 */
export function watchDatabaseTiming(): void {
  const durations: number[] = [];
  const connectStarts = new WeakMap<object, number>();

  dc.subscribe("tracing:postgres:connect:start", (context) => connectStarts.set(context as object, performance.now()));
  dc.subscribe("tracing:postgres:connect:asyncEnd", (context) => {
    const start = connectStarts.get(context as object);
    if (start === undefined) return;
    console.info(`[db] ${(context as ConnectContext).error ? "連線失敗" : "建立連線"} ${ms(performance.now() - start)}`);
  });

  dc.subscribe("tracing:postgres:query:asyncEnd", (context) => {
    const { query, queued, sent, complete } = context as QueryContext;
    if (sent === undefined || complete === undefined) return;
    const total = complete - (queued ?? sent);
    if (total >= SLOW_QUERY_MS) console.info(`[db] 慢查詢 ${queryLabel(query)} 共 ${ms(total)} 送出後 ${ms(complete - sent)}`);
    durations.push(complete - sent);
    if (durations.length < SUMMARY_EVERY) return;
    console.info(summaryLine(durations));
    durations.length = 0;
  });

  dc.subscribe("postgres:pool", (message) => {
    const { event, waited } = message as PoolMessage;
    if (event === "lease" && waited !== undefined && waited >= SLOW_LEASE_MS) console.info(`[db] 等連線池 ${ms(waited)}`);
  });
}
