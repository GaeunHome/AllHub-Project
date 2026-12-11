import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "@/core/db";
import { taipeiDateKey } from "@/core/time";
import { koreanProgress } from "../data/schema";
import { attemptItems, sheetOf } from "../lib/topik";
import { answerItemId, bestItemId, parseTopikItem, scoreSheet } from "../lib/topik-rules";
import type { DayStats } from "./sync-days";

// 同步的交易裡寫 TOPIK 模擬考的成績 一次交卷是一份


/** 一次交卷 size 是送來幾題 listen read 是伺服器照題目重算的分數 */
export type MockAttempt = { paper: string; at: Date; chosen: Record<string, number>; size: number; listen: number; read: number };

/** 模擬考的每題照卷子與交卷時間分成一份一份 不完整或選項超出範圍的那一份整份不收 */
export function mockAttempts(entries: { item: string; score: number; at: Date }[]): MockAttempt[] {
  const groups = new Map<string, { paper: string; at: Date; chosen: Record<string, number>; size: number }>();
  for (const { item, score, at } of entries) {
    const ref = parseTopikItem(item);
    if (ref?.kind !== "answer") continue;
    const key = `${ref.paper} ${at.toISOString()}`;
    const group = groups.get(key) ?? { paper: ref.paper, at, chosen: {}, size: 0 };
    group.chosen[ref.question] = score;
    group.size++;
    groups.set(key, group);
  }
  return [...groups.values()].flatMap((group) => {
    const items = group.size === Object.keys(group.chosen).length ? attemptItems(group) : null;
    if (!items) return [];
    const score = scoreSheet(sheetOf(items), group.chosen);
    return [{ ...group, listen: score.listen, read: score.read }];
  });
}

/**
 * 每題存最近一次選了第幾個 最高分的兩列是總分最高的那一次的聽力與閱讀 一樣高時留先考的
 * 兩列的 updated_at 是最近一次交卷的時間 不晚於它的是重送或另一台裝置晚送的 不再算
 */
export async function recordMocks(tx: Executor, userId: string, attempts: MockAttempt[], days: Map<string, DayStats>): Promise<number> {
  if (attempts.length === 0) return 0;
  const papers = [...new Set(attempts.map((attempt) => attempt.paper))];
  const bestIds = papers.flatMap((paper) => [bestItemId(paper, "listen"), bestItemId(paper, "read")]);
  const existing = await tx
    .select({ item: koreanProgress.itemId, bestScore: koreanProgress.bestScore, attempts: koreanProgress.attempts, completedAt: koreanProgress.completedAt, updatedAt: koreanProgress.updatedAt })
    .from(koreanProgress)
    .where(and(eq(koreanProgress.userId, userId), inArray(koreanProgress.itemId, bestIds)));
  const best = new Map(existing.map(({ item, ...row }) => [item, row]));
  let saved = 0;
  for (const attempt of [...attempts].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const listenId = bestItemId(attempt.paper, "listen");
    const readId = bestItemId(attempt.paper, "read");
    const listen = best.get(listenId);
    const read = best.get(readId);
    if (listen && attempt.at.getTime() <= listen.updatedAt.getTime()) continue;
    const kept = listen && read && attempt.listen + attempt.read <= listen.bestScore + read.bestScore;
    const times = (listen?.attempts ?? 0) + 1;
    const first = listen?.completedAt ?? attempt.at;
    best.set(listenId, { bestScore: kept ? listen.bestScore : attempt.listen, attempts: times, completedAt: first, updatedAt: attempt.at });
    best.set(readId, { bestScore: kept ? read.bestScore : attempt.read, attempts: times, completedAt: first, updatedAt: attempt.at });
    await tx
      .insert(koreanProgress)
      .values(Object.entries(attempt.chosen).map(([question, chosen]) => ({ userId, itemId: answerItemId(attempt.paper, question), bestScore: chosen, attempts: 1, completedAt: attempt.at, updatedAt: attempt.at })))
      .onConflictDoUpdate({
        target: [koreanProgress.userId, koreanProgress.itemId],
        set: { bestScore: sql`excluded.best_score`, attempts: sql`${koreanProgress.attempts} + 1`, completedAt: sql`coalesce(${koreanProgress.completedAt}, excluded.completed_at)`, updatedAt: sql`excluded.updated_at` },
      });
    await tx
      .insert(koreanProgress)
      .values([
        { userId, itemId: listenId, ...best.get(listenId)! },
        { userId, itemId: readId, ...best.get(readId)! },
      ])
      .onConflictDoUpdate({
        target: [koreanProgress.userId, koreanProgress.itemId],
        set: { bestScore: sql`excluded.best_score`, attempts: sql`excluded.attempts`, completedAt: sql`excluded.completed_at`, updatedAt: sql`excluded.updated_at` },
      });
    saved += attempt.size;
    const day = taipeiDateKey(attempt.at);
    const stats = days.get(day) ?? { reviews: 0, newCards: 0, lessons: 0 };
    days.set(day, { ...stats, lessons: stats.lessons + 1 });
  }
  return saved;
}
