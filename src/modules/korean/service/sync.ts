import "server-only";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { lockUserRow } from "@/core/db/users";
import { addDaysToKey, taipeiDateKey } from "@/core/time";
import { koreanCards, koreanDays, koreanProgress } from "../data/schema";
import { grammarCardId, lessonOfGrammarCard } from "../lib/grammar-review";
import { findGrammarLesson, isKnownProgressItem } from "../lib/lessons";
import { ANSWER_MAX_AGE_MS, ANSWER_MAX_AHEAD_MS, DAY_RETENTION_DAYS } from "../lib/rules";
import { isKnownShadowItem } from "../lib/shadowing";
import { NEW_CARD, nextCard, nextGrammarCard, passedGrammarCard, type CardStage, type CardState, type GrammarRating, type Rating } from "../lib/srs";
import { isKnownTopikItem } from "../lib/topik";
import { parseTopikItem } from "../lib/topik-rules";
import { isKnownCard } from "../lib/vocab-index";
import { isKnownWritingItem } from "../lib/writing";
import { isWritingScore, parseWritingItem } from "../lib/writing-rules";
import { recordDays, type DayStats } from "./sync-days";
import { mockAttempts, recordMocks } from "./sync-mocks";
import { recordProgress } from "./sync-progress";

// 瀏覽器先把作答與課的分數存起來 整批送來 伺服器照作答時間重算 不信瀏覽器算好的結果
// userId 一律是登入者 卡片與課的 id 只決定是哪一項 跟 userId 一起當主鍵 寫不到別人的列

export type Answer = { card: string; rating: Rating; at: string };

/**
 * 上完一課 score 是第一次就答對的比例 0 到 100 練完一組跟讀是每句自評的平均 TOPIK 題型練習是答對率
 * 模擬考每題一筆 score 是選了第幾個 0 是沒答 同一次交卷的 at 一樣 寫作的自評是 0 50 100 字數除以 10
 */
export type ProgressEntry = { item: string; score: number; at: string };

/** 回給瀏覽器的卡片狀態 時間是 ISO 字串 */
export type SyncedCard = { card: string; state: CardStage; step: number; intervalDays: number; ease: number; reps: number; lapses: number; dueAt: string };

export type ProgressResult = { saved: number; skipped: number; rejected: number };

/** scheduled 是這一批第一次及格 排進文法複習的課數 */
export type SyncResult = { saved: number; skipped: number; rejected: number; cards: SyncedCard[]; progress: ProgressResult; scheduled: number; serverTime: string };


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

/** 文法複習的作答 現在還有的文法課才收 沒有簡單 有沒有及格過要在交易裡查 */
function isGrammarAnswer(answer: Answer): answer is Answer & { rating: GrammarRating } {
  const lesson = lessonOfGrammarCard(answer.card);
  return lesson !== null && findGrammarLesson(lesson) !== undefined && answer.rating !== 4;
}

/** 寫作的自評只有三種 字數與模擬寫作是 0 到 100 */
function isWritingEntry(entry: ProgressEntry): boolean {
  if (!isKnownWritingItem(entry.item)) return false;
  return parseWritingItem(entry.item)?.kind !== "score" || isWritingScore(entry.score);
}

export async function syncStudy(userId: string, batch: { answers: Answer[]; progress: ProgressEntry[] }, now = new Date()): Promise<SyncResult> {
  const valid = accepted(batch.answers, (answer) => isKnownCard(answer.card), now);
  const grammar = accepted(batch.answers.filter(isGrammarAnswer), () => true, now);
  const known = accepted(batch.progress, (entry) => isKnownProgressItem(entry.item) || isKnownShadowItem(entry.item) || isKnownTopikItem(entry.item) || isWritingEntry(entry), now);
  const lessons = known.filter((entry) => parseTopikItem(entry.item)?.kind !== "answer");
  const mocks = mockAttempts(known.filter((entry) => parseTopikItem(entry.item)?.kind === "answer"));
  const mockEntries = mocks.reduce((sum, attempt) => sum + attempt.size, 0);
  const progressRejected = batch.progress.length - lessons.length - mockEntries;
  const serverTime = now.toISOString();
  if (valid.length === 0 && grammar.length === 0 && lessons.length === 0 && mocks.length === 0) {
    return { saved: 0, skipped: 0, rejected: batch.answers.length, cards: [], progress: { saved: 0, skipped: 0, rejected: progressRejected }, scheduled: 0, serverTime };
  }

  return db().transaction(async (tx) => {
    // 同一個人的兩次同步排隊 兩台裝置同時送也不會算兩次
    await lockUserRow(tx, userId, "no key update");
    const days = new Map<string, DayStats>();
    const recorded = await recordProgress(tx, userId, lessons, days);
    const progressSaved = recorded.saved + (await recordMocks(tx, userId, mocks, days));
    // 同一批先上完課再複習也算 所以在寫入課的分數之後查
    const passedAt = await passedGrammar(tx, userId, grammar);
    const reviews = grammar.filter((answer) => passedAt.has(answer.card));
    const rejected = batch.answers.length - valid.length - reviews.length;
    const ids = [...new Set([...valid, ...reviews].map((answer) => answer.card))];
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

    // 還沒有卡的及格課 當成及格那一刻排進來的卡 文法複習不算新單字
    for (const { card, rating, at } of reviews) {
      const passed = passedAt.get(card)!;
      const current = cards.get(card) ?? { ...passedGrammarCard(passed), lastReviewedAt: passed };
      if (at.getTime() <= current.lastReviewedAt.getTime()) continue;
      cards.set(card, { ...nextGrammarCard(current, rating, at), lastReviewedAt: at });
      touched.add(card);
      saved++;
      const day = taipeiDateKey(at);
      const stats = days.get(day) ?? { reviews: 0, newCards: 0, lessons: 0 };
      days.set(day, { ...stats, reviews: stats.reviews + 1 });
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
    return {
      saved,
      skipped: valid.length + reviews.length - saved,
      rejected,
      cards: synced,
      progress: { saved: progressSaved, skipped: lessons.length + mockEntries - progressSaved, rejected: progressRejected },
      scheduled: recorded.scheduled,
      serverTime,
    };
  });
}

/** 這些作答的課自己及格過的時間 key 是卡片 id 沒及格過的不在裡面 */
async function passedGrammar(tx: Executor, userId: string, answers: readonly { card: string }[]): Promise<Map<string, Date>> {
  const items = [...new Set(answers.map((answer) => `lesson:${lessonOfGrammarCard(answer.card)}`))];
  if (items.length === 0) return new Map();
  const rows = await tx
    .select({ item: koreanProgress.itemId, completedAt: koreanProgress.completedAt })
    .from(koreanProgress)
    .where(and(eq(koreanProgress.userId, userId), inArray(koreanProgress.itemId, items), isNotNull(koreanProgress.completedAt)));
  return new Map(rows.map((row) => [grammarCardId(row.item.slice("lesson:".length)), row.completedAt!]));
}
