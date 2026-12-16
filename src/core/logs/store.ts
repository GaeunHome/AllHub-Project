import "server-only";
import { createHash } from "node:crypto";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "../db";
import { coreLogs, type LogLevel } from "../db/schema";
import { LOG_RETENTION_DAYS, retentionCutoff } from "../retention";
import { deleteExpired } from "../retention/cleanup";
import { HOUR_MS } from "../time";
import type { LogEntry } from "./entry";

/** 頁面最多列這麼多 同一小時同一則已經合併成一列 */
export const LOG_PAGE_LIMIT = 500;

export type LogRow = typeof coreLogs.$inferSelect;
export type LogQuery = { scope?: string; level?: LogLevel };

const hashOf = (...parts: (string | number)[]) => createHash("sha256").update(parts.join("|")).digest("hex");

/** 同一小時同一則合併成一列算次數 迴圈裡一直印的錯誤也只多一列 */
export async function writeLog(entry: LogEntry, now = new Date()): Promise<void> {
  const mergeKey = hashOf(Math.floor(now.getTime() / HOUR_MS), entry.level, entry.scope, entry.message);
  await db()
    .insert(coreLogs)
    .values({ ...entry, firstAt: now, lastAt: now, mergeKey })
    .onConflictDoUpdate({ target: coreLogs.mergeKey, set: { count: sql`${coreLogs.count} + 1`, lastAt: now } });
}

/** 最後一次超過 3 天的刪掉 還在發生的留著 */
export function cleanupLogs(now = new Date()): Promise<string> {
  return deleteExpired(coreLogs.lastAt, "錯誤與警告紀錄", now, LOG_RETENTION_DAYS);
}

/** 站長的紀錄頁 每次直接讀 新的在前 */
export function listLogs({ scope, level }: LogQuery): Promise<LogRow[]> {
  return db()
    .select()
    .from(coreLogs)
    .where(and(scope ? eq(coreLogs.scope, scope) : undefined, level ? eq(coreLogs.level, level) : undefined))
    .orderBy(desc(coreLogs.lastAt), desc(coreLogs.id))
    .limit(LOG_PAGE_LIMIT);
}

/** 系統狀態頁的入口寫最近 3 天各幾列 */
export async function countRecentLogs(now = new Date()): Promise<Record<LogLevel, number>> {
  const rows = await db()
    .select({ level: coreLogs.level, rows: count() })
    .from(coreLogs)
    .where(gte(coreLogs.lastAt, retentionCutoff(now, LOG_RETENTION_DAYS)))
    .groupBy(coreLogs.level);
  return { error: 0, warn: 0, ...Object.fromEntries(rows.map((row) => [row.level, row.rows])) };
}
