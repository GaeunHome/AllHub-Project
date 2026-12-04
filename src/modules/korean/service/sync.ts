import "server-only";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { lockUserRow } from "@/core/db/users";
import { addDaysToKey, taipeiDateKey } from "@/core/time";
import { koreanCards, koreanDays, koreanProgress, koreanSettings } from "../data/schema";
import { isPassed } from "../lib/lesson-rules";
import { isKnownProgressItem } from "../lib/lessons";
import { ANSWER_MAX_AGE_MS, ANSWER_MAX_AHEAD_MS, DAY_RETENTION_DAYS, extendStreak, type Streak } from "../lib/rules";
import { isKnownShadowItem } from "../lib/shadowing";
import { isShadowItem } from "../lib/shadowing-rules";
import { NEW_CARD, nextCard, type CardStage, type CardState, type Rating } from "../lib/srs";
import { isKnownCard } from "../lib/vocab-index";

// 瀏覽器先把作答與課的分數存起來 整批送來 伺服器照作答時間重算 不信瀏覽器算好的結果
// userId 一律是登入者 卡片與課的 id 只決定是哪一項 跟 userId 一起當主鍵 寫不到別人的列

export type Answer = { card: string; rating: Rating; at: string };

/** 上完一課 score 是第一次就答對的比例 0 到 100 練完一組跟讀是每句自評的平均 */
export type ProgressEntry = { item: string; score: number; at: string };

/** 回給瀏覽器的卡片狀態 時間是 ISO 字串 */
export type SyncedCard = { card: string; state: CardStage; step: number; intervalDays: number; ease: number; reps: number; lapses: number; dueAt: string };

export type ProgressResult = { saved: number; skipped: number; rejected: number };

export type SyncResult = { saved: number; skipped: number; rejected: number; cards: SyncedCard[]; progress: ProgressResult; serverTime: string };

type DayStats = { reviews: number; newCards: number; lessons: number };

type Row = CardState & { lastReviewedAt: Date };

const CARD_COLUMNS = {
  card: koreanCards.cardId,
  state: koreanCards.state,
  step: koreanCards.step,
  intervalDays: koreanCards.intervalDays,
  ease: koreanCards.ease,
  reps: koreanCards.reps,
  lapses: koreanCards.lapses,
  dueAt: koreanCards.dueAt,
  lastReviewedAt: koreanCards.lastReviewedAt,
};

const inWindow = (at: Date, now: Date) => !Number.isNaN(at.getTime()) && at.getTime() >= now.getTime() - ANSWER_MAX_AGE_MS && at.getTime() <= now.getTime() + ANSWER_MAX_AHEAD_MS;

/** 不認得的卡或課 時間格式不對或時鐘差太多的那一項丟掉 其他照收 照時間排好 */
function accepted<T extends { at: string }>(items: T[], known: (item: T) => boolean, now: Date): (Omit<T, "at"> & { at: Date })[] {
  return items
    .map((item, order) => ({ item, at: new Date(item.at), order }))
    .filter(({ item, at }) => known(item) && inWindow(at, now))
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.order - b.order)
    .map(({ item, at }) => ({ ...item, at }));
}

export const syncAnswers = (userId: string, answers: Answer[], now = new Date()): Promise<SyncResult> => syncStudy(userId, { answers, progress: [] }, now);

export async function syncStudy(userId: string, batch: { answers: Answer[]; progress: ProgressEntry[] }, now = new Date()): Promise<SyncResult> {
  const valid = accepted(batch.answers, (answer) => isKnownCard(answer.card), now);
  const lessons = accepted(batch.progress, (entry) => isKnownProgressItem(entry.item) || isKnownShadowItem(entry.item), now);
  const rejected = batch.answers.length - valid.length;
  const progressRejected = batch.progress.length - lessons.length;
  const serverTime = now.toISOString();
  if (valid.length === 0 && lessons.length === 0) return { saved: 0, skipped: 0, rejected, cards: [], progress: { saved: 0, skipped: 0, rejected: progressRejected }, serverTime };

  return db().transaction(async (tx) => {
    // 同一個人的兩次同步排隊 兩台裝置同時送也不會算兩次
    await lockUserRow(tx, userId, "no key update");
    const days = new Map<string, DayStats>();
    const progressSaved = await recordProgress(tx, userId, lessons, days);
    const ids = [...new Set(valid.map((answer) => answer.card))];
    const existing =
      ids.length === 0
        ? []
        : await tx
            .select(CARD_COLUMNS)
            .from(koreanCards)
            .where(and(eq(koreanCards.userId, userId), inArray(koreanCards.cardId, ids)));
    const cards = new Map<string, Row>(existing.map(({ card, ...row }) => [card, { ...row, state: row.state as CardStage }]));
    const touched = new Set<string>();
    let saved = 0;

    for (const { card, rating, at } of valid) {
      const current = cards.get(card);
      // 不晚於上一次作答的是重送 或另一台裝置晚送的 已經算過了
      if (current && at.getTime() <= current.lastReviewedAt.getTime()) continue;
      const next = nextCard(current ?? NEW_CARD, rating, at);
      cards.set(card, { ...next, lastReviewedAt: at });
      touched.add(card);
      saved++;
      const day = taipeiDateKey(at);
      const stats = days.get(day) ?? { reviews: 0, newCards: 0, lessons: 0 };
      days.set(day, { ...stats, reviews: stats.reviews + 1, newCards: stats.newCards + (current ? 0 : 1) });
    }

    if (touched.size > 0) {
      const rows = [...touched].map((card) => {
        const { state, step, intervalDays, ease, reps, lapses, dueAt, lastReviewedAt } = cards.get(card)!;
        return { userId, cardId: card, state, step, intervalDays, ease, reps, lapses, dueAt, lastReviewedAt };
      });
      await tx
        .insert(koreanCards)
        .values(rows)
        .onConflictDoUpdate({
          target: [koreanCards.userId, koreanCards.cardId],
          set: {
            state: sql`excluded.state`,
            step: sql`excluded.step`,
            intervalDays: sql`excluded.interval_days`,
            ease: sql`excluded.ease`,
            reps: sql`excluded.reps`,
            lapses: sql`excluded.lapses`,
            dueAt: sql`excluded.due_at`,
            lastReviewedAt: sql`excluded.last_reviewed_at`,
            updatedAt: sql`now()`,
          },
        });
    }
    if (days.size > 0) await recordDays(tx, userId, days);

    // 不加排程 每次同步順便刪自己超過保留期的每日紀錄
    await tx.delete(koreanDays).where(and(eq(koreanDays.userId, userId), lt(koreanDays.day, addDaysToKey(taipeiDateKey(now), -DAY_RETENTION_DAYS))));

    const synced = [...touched].map((card) => {
      const { state, step, intervalDays, ease, reps, lapses, dueAt } = cards.get(card)!;
      return { card, state, step, intervalDays, ease, reps, lapses, dueAt: dueAt.toISOString() };
    });
    return { saved, skipped: valid.length - saved, rejected, cards: synced, progress: { saved: progressSaved, skipped: lessons.length - progressSaved, rejected: progressRejected }, serverTime };
  });
}

/**
 * 課的最高分取大的 第一次及格記下時間 跟讀照規劃存最近一次的自評 第一次練完就記下時間 次數都加一
 * updated_at 記瀏覽器記下的最後一次上課時間 不晚於它的是重送或另一台裝置晚送的 不再算
 */
async function recordProgress(tx: Executor, userId: string, entries: { item: string; score: number; at: Date }[], days: Map<string, DayStats>): Promise<number> {
  if (entries.length === 0) return 0;
  const items = [...new Set(entries.map((entry) => entry.item))];
  const existing = await tx
    .select({ item: koreanProgress.itemId, bestScore: koreanProgress.bestScore, attempts: koreanProgress.attempts, completedAt: koreanProgress.completedAt, updatedAt: koreanProgress.updatedAt })
    .from(koreanProgress)
    .where(and(eq(koreanProgress.userId, userId), inArray(koreanProgress.itemId, items)));
  const rows = new Map(existing.map(({ item, ...row }) => [item, row]));
  const touched = new Set<string>();
  let saved = 0;
  for (const { item, score, at } of entries) {
    const current = rows.get(item);
    if (current && at.getTime() <= current.updatedAt.getTime()) continue;
    const shadow = isShadowItem(item);
    rows.set(item, {
      bestScore: shadow ? score : Math.max(current?.bestScore ?? 0, score),
      attempts: (current?.attempts ?? 0) + 1,
      completedAt: current?.completedAt ?? (shadow || isPassed(score) ? at : null),
      updatedAt: at,
    });
    touched.add(item);
    saved++;
    const day = taipeiDateKey(at);
    const stats = days.get(day) ?? { reviews: 0, newCards: 0, lessons: 0 };
    days.set(day, { ...stats, lessons: stats.lessons + 1 });
  }
  if (touched.size === 0) return 0;
  await tx
    .insert(koreanProgress)
    .values([...touched].map((item) => ({ userId, itemId: item, ...rows.get(item)! })))
    .onConflictDoUpdate({
      target: [koreanProgress.userId, koreanProgress.itemId],
      set: { bestScore: sql`excluded.best_score`, attempts: sql`excluded.attempts`, completedAt: sql`excluded.completed_at`, updatedAt: sql`excluded.updated_at` },
    });
  return saved;
}

/** 每天的量累加 連續天數照日期由舊到新算 上完一課也算那天有學 */
async function recordDays(tx: Executor, userId: string, days: Map<string, DayStats>): Promise<void> {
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
