import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Executor } from "@/core/db";
import { taipeiDateKey } from "@/core/time";
import { koreanCards, koreanProgress } from "../data/schema";
import { isPassed } from "../lib/lesson-rules";
import { grammarCardId } from "../lib/grammar-review";
import { findGrammarLesson } from "../lib/lessons";
import { isShadowItem } from "../lib/shadowing-rules";
import { passedGrammarCard } from "../lib/srs";
import { parseTopikItem } from "../lib/topik-rules";
import { parseWritingItem } from "../lib/writing-rules";
import type { DayStats } from "./sync-days";

// 同步的交易裡寫課 跟讀 題型練習與寫作的進度 文法課第一次及格時排進文法複習


const grammarLessonItem = (item: string) => (item.startsWith("lesson:") && findGrammarLesson(item.slice("lesson:".length)) ? item.slice("lesson:".length) : null);

/**
 * 課的最高分取大的 第一次及格記下時間 跟讀 題型練習與寫作存最近一次 第一次就記下時間 次數都加一
 * updated_at 記瀏覽器記下的最後一次上課時間 不晚於它的是重送或另一台裝置晚送的 不再算
 */
export async function recordProgress(tx: Executor, userId: string, entries: { item: string; score: number; at: Date }[], days: Map<string, DayStats>): Promise<{ saved: number; scheduled: number }> {
  if (entries.length === 0) return { saved: 0, scheduled: 0 };
  const items = [...new Set(entries.map((entry) => entry.item))];
  const existing = await tx
    .select({ item: koreanProgress.itemId, bestScore: koreanProgress.bestScore, attempts: koreanProgress.attempts, completedAt: koreanProgress.completedAt, updatedAt: koreanProgress.updatedAt })
    .from(koreanProgress)
    .where(and(eq(koreanProgress.userId, userId), inArray(koreanProgress.itemId, items)));
  const rows = new Map(existing.map(({ item, ...row }) => [item, row]));
  const passedBefore = new Set(existing.filter((row) => row.completedAt !== null).map((row) => row.item));
  const touched = new Set<string>();
  let saved = 0;
  for (const { item, score, at } of entries) {
    const current = rows.get(item);
    if (current && at.getTime() <= current.updatedAt.getTime()) continue;
    // 跟讀 TOPIK 的題型練習與寫作存最近一次 課存最高分
    const writing = parseWritingItem(item);
    const shadow = isShadowItem(item) || parseTopikItem(item)?.kind === "type" || writing !== null;
    rows.set(item, {
      bestScore: shadow ? score : Math.max(current?.bestScore ?? 0, score),
      attempts: (current?.attempts ?? 0) + 1,
      completedAt: current?.completedAt ?? (shadow || isPassed(score) ? at : null),
      updatedAt: at,
    });
    touched.add(item);
    saved++;
    // 寫作的字數跟自評一起送 只算一次上課
    if (writing !== null && writing.kind !== "score") continue;
    const day = taipeiDateKey(at);
    const stats = days.get(day) ?? { reviews: 0, newCards: 0, lessons: 0 };
    days.set(day, { ...stats, lessons: stats.lessons + 1 });
  }
  if (touched.size === 0) return { saved: 0, scheduled: 0 };
  await tx
    .insert(koreanProgress)
    .values([...touched].map((item) => ({ userId, itemId: item, ...rows.get(item)! })))
    .onConflictDoUpdate({
      target: [koreanProgress.userId, koreanProgress.itemId],
      set: { bestScore: sql`excluded.best_score`, attempts: sql`excluded.attempts`, completedAt: sql`excluded.completed_at`, updatedAt: sql`excluded.updated_at` },
    });
  return { saved, scheduled: await scheduleGrammar(tx, userId, [...touched].filter((item) => !passedBefore.has(item)).map((item) => ({ item, passedAt: rows.get(item)!.completedAt }))) };
}

/** 文法課第一次及格 排進間隔複習 已經有卡的不動 回傳排進去幾課 */
async function scheduleGrammar(tx: Executor, userId: string, passed: { item: string; passedAt: Date | null }[]): Promise<number> {
  const values = passed.flatMap(({ item, passedAt }) => {
    const lesson = grammarLessonItem(item);
    if (lesson === null || passedAt === null) return [];
    const { state, step, intervalDays, ease, reps, lapses, dueAt } = passedGrammarCard(passedAt);
    return [{ userId, cardId: grammarCardId(lesson), state, step, intervalDays, ease, reps, lapses, dueAt, lastReviewedAt: passedAt }];
  });
  if (values.length === 0) return 0;
  const inserted = await tx.insert(koreanCards).values(values).onConflictDoNothing().returning({ card: koreanCards.cardId });
  return inserted.length;
}
