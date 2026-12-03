import "server-only";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { lockUserRow } from "@/core/db/users";
import { addDaysToKey, taipeiDateKey } from "@/core/time";
import { koreanCards, koreanDays, koreanSettings } from "../data/schema";
import { ANSWER_MAX_AGE_MS, ANSWER_MAX_AHEAD_MS, DAY_RETENTION_DAYS, extendStreak, type Streak } from "../lib/rules";
import { NEW_CARD, nextCard, type CardStage, type CardState, type Rating } from "../lib/srs";
import { isKnownCard } from "../lib/vocab-index";

// 瀏覽器先把作答存起來 整批送來 伺服器照作答時間重算 不信瀏覽器算好的結果
// userId 一律是登入者 卡片 id 只決定是哪一張 跟 userId 一起當主鍵 寫不到別人的列

export type Answer = { card: string; rating: Rating; at: string };

/** 回給瀏覽器的卡片狀態 時間是 ISO 字串 */
export type SyncedCard = { card: string; state: CardStage; step: number; intervalDays: number; ease: number; reps: number; lapses: number; dueAt: string };

export type SyncResult = { saved: number; skipped: number; rejected: number; cards: SyncedCard[]; serverTime: string };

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

/** 不認得的卡 時間格式不對或時鐘差太多的那一題丟掉 其他照收 */
function accepted(answers: Answer[], now: Date): { card: string; rating: Rating; at: Date }[] {
  return answers
    .map((answer, order) => ({ ...answer, at: new Date(answer.at), order }))
    .filter(({ card, at }) => isKnownCard(card) && !Number.isNaN(at.getTime()) && at.getTime() >= now.getTime() - ANSWER_MAX_AGE_MS && at.getTime() <= now.getTime() + ANSWER_MAX_AHEAD_MS)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.order - b.order);
}

export async function syncAnswers(userId: string, answers: Answer[], now = new Date()): Promise<SyncResult> {
  const valid = accepted(answers, now);
  const rejected = answers.length - valid.length;
  const serverTime = now.toISOString();
  if (valid.length === 0) return { saved: 0, skipped: 0, rejected, cards: [], serverTime };

  return db().transaction(async (tx) => {
    // 同一個人的兩次同步排隊 兩台裝置同時送也不會算兩次
    await lockUserRow(tx, userId, "no key update");
    const ids = [...new Set(valid.map((answer) => answer.card))];
    const existing = await tx
      .select(CARD_COLUMNS)
      .from(koreanCards)
      .where(and(eq(koreanCards.userId, userId), inArray(koreanCards.cardId, ids)));
    const cards = new Map<string, Row>(existing.map(({ card, ...row }) => [card, { ...row, state: row.state as CardStage }]));
    const touched = new Set<string>();
    const days = new Map<string, { reviews: number; newCards: number }>();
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
      const stats = days.get(day) ?? { reviews: 0, newCards: 0 };
      days.set(day, { reviews: stats.reviews + 1, newCards: stats.newCards + (current ? 0 : 1) });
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
      await recordDays(tx, userId, days);
    }

    // 不加排程 每次同步順便刪自己超過保留期的每日紀錄
    await tx.delete(koreanDays).where(and(eq(koreanDays.userId, userId), lt(koreanDays.day, addDaysToKey(taipeiDateKey(now), -DAY_RETENTION_DAYS))));

    const synced = [...touched].map((card) => {
      const { state, step, intervalDays, ease, reps, lapses, dueAt } = cards.get(card)!;
      return { card, state, step, intervalDays, ease, reps, lapses, dueAt: dueAt.toISOString() };
    });
    return { saved, skipped: valid.length - saved, rejected, cards: synced, serverTime };
  });
}

/** 每天的量累加 連續天數照日期由舊到新算 */
async function recordDays(tx: Executor, userId: string, days: Map<string, { reviews: number; newCards: number }>): Promise<void> {
  const sorted = [...days.entries()].sort(([a], [b]) => a.localeCompare(b));
  await tx
    .insert(koreanDays)
    .values(sorted.map(([day, stats]) => ({ userId, day, reviews: stats.reviews, newCards: stats.newCards })))
    .onConflictDoUpdate({
      target: [koreanDays.userId, koreanDays.day],
      set: { reviews: sql`${koreanDays.reviews} + excluded.reviews`, newCards: sql`${koreanDays.newCards} + excluded.new_cards` },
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
