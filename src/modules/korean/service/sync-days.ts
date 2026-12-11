import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Executor } from "@/core/db";
import { koreanDays, koreanSettings } from "../data/schema";
import { extendStreak, type Streak } from "../lib/rules";

// 同步的交易裡累加每天的學習量與連續天數 sync.ts 的 syncStudy 呼叫


export type DayStats = { reviews: number; newCards: number; lessons: number };

/** 每天的量累加 連續天數照日期由舊到新算 上完一課也算那天有學 */
export async function recordDays(tx: Executor, userId: string, days: Map<string, DayStats>): Promise<void> {
  const sorted = [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
  await tx
    .insert(koreanDays)
    .values(sorted.map(([day, stats]) => ({ userId, day, reviews: stats.reviews, newCards: stats.newCards, lessons: stats.lessons })))
    .onConflictDoUpdate({
      target: [koreanDays.userId, koreanDays.day],
      set: { reviews: sql`${koreanDays.reviews} + excluded.reviews`, newCards: sql`${koreanDays.newCards} + excluded.new_cards`, lessons: sql`${koreanDays.lessons} + excluded.lessons` },
    });

  const [settings] = await tx
    .select({ days: koreanSettings.streakDays, best: koreanSettings.bestStreak, last: koreanSettings.lastStudyOn })
    .from(koreanSettings)
    .where(eq(koreanSettings.userId, userId));
  const streak = sorted.reduce<Streak>((acc, [day]) => extendStreak(acc, day), settings ?? { days: 0, best: 0, last: null });
  await tx
    .insert(koreanSettings)
    .values({ userId, streakDays: streak.days, bestStreak: streak.best, lastStudyOn: streak.last })
    .onConflictDoUpdate({
      target: koreanSettings.userId,
      set: { streakDays: streak.days, bestStreak: streak.best, lastStudyOn: streak.last, updatedAt: sql`now()` },
    });
}
