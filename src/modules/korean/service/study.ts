import "server-only";
import { and, asc, count, desc, eq, isNotNull, like, lt, notLike, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { addDaysToKey, taipeiInstant } from "@/core/time";
import { koreanCards, koreanDays, koreanProgress, koreanSettings } from "../data/schema";
import { grammarCardId, lessonOfGrammarCard, type GrammarCard } from "../lib/grammar-review";
import { findGrammarLesson } from "../lib/lessons";
import { DEFAULT_DAILY_NEW, type DailyNew, type Streak } from "../lib/rules";
import { passedGrammarCard, type CardStage } from "../lib/srs";
import type { SyncedCard } from "./sync";

// userId 一律是登入者 每個讀取都只看自己的列
// 今天是哪一天由呼叫端決定 快取裡不讀現在的時間

type StudyDay = { day: string; reviews: number; newCards: number; lessons: number };

export type StudySummary = {
  /** 還沒標已經會了的卡 照到期的台北日期分組 */
  dueByDay: Record<string, number>;
  /** 最近 14 天有紀錄的日子 新的在前 */
  days: StudyDay[];
  learned: number;
  dailyNew: DailyNew;
  streak: Streak;
};

const RECENT_DAYS = 14;

const taipeiDayOf = sql<string>`to_char(${koreanCards.dueAt} at time zone 'Asia/Taipei', 'YYYY-MM-DD')`;

// 文法卡跟單字卡放在同一張表 單字的到期張數與學過幾張不算文法卡
const GRAMMAR_CARDS = "g:%";
const ownWords = (userId: string) => and(eq(koreanCards.userId, userId), notLike(koreanCards.cardId, GRAMMAR_CARDS));

export async function readSummary(userId: string): Promise<StudySummary> {
  const [groups, days, [settings]] = await Promise.all([
    // 到期張數與學過幾張讀同一批卡 合成一句少一次資料庫來回
    db()
      .select({ day: taipeiDayOf, due: sql<number>`count(*) filter (where ${eq(koreanCards.known, false)})`.mapWith(Number), cards: count() })
      .from(koreanCards)
      .where(ownWords(userId))
      .groupBy(taipeiDayOf),
    db()
      .select({ day: koreanDays.day, reviews: koreanDays.reviews, newCards: koreanDays.newCards, lessons: koreanDays.lessons })
      .from(koreanDays)
      .where(eq(koreanDays.userId, userId))
      .orderBy(desc(koreanDays.day))
      .limit(RECENT_DAYS),
    db()
      .select({ dailyNew: koreanSettings.dailyNew, days: koreanSettings.streakDays, best: koreanSettings.bestStreak, last: koreanSettings.lastStudyOn })
      .from(koreanSettings)
      .where(eq(koreanSettings.userId, userId)),
  ]);
  return {
    dueByDay: Object.fromEntries(groups.filter((group) => group.due > 0).map((group) => [group.day, group.due])),
    days,
    learned: groups.reduce((total, group) => total + group.cards, 0),
    dailyNew: (settings?.dailyNew ?? DEFAULT_DAILY_NEW) as DailyNew,
    streak: settings ? { days: settings.days, best: settings.best, last: settings.last } : { days: 0, best: 0, last: null },
  };
}

/** 到期日在 today 當天或更早的卡 照到期時間排 學習中的卡今天稍晚到期的也算 */
export async function listDueCards(userId: string, today: string): Promise<SyncedCard[]> {
  const tomorrow = taipeiInstant(addDaysToKey(today, 1));
  const rows = await db()
    .select({
      card: koreanCards.cardId,
      state: koreanCards.state,
      step: koreanCards.step,
      intervalDays: koreanCards.intervalDays,
      ease: koreanCards.ease,
      reps: koreanCards.reps,
      lapses: koreanCards.lapses,
      dueAt: koreanCards.dueAt,
    })
    .from(koreanCards)
    .where(and(ownWords(userId), eq(koreanCards.known, false), lt(koreanCards.dueAt, tomorrow)))
    .orderBy(asc(koreanCards.dueAt), asc(koreanCards.cardId));
  return rows.map((row) => ({ ...row, state: row.state as CardStage, dueAt: row.dueAt.toISOString() }));
}

/** 這個人學過的卡 挑新單字時跳過 */
export async function listLearnedIds(userId: string): Promise<string[]> {
  const rows = await db().select({ card: koreanCards.cardId }).from(koreanCards).where(ownWords(userId));
  return rows.map((row) => row.card);
}

/**
 * 文法複習的卡 現在還有的文法課才算
 * 上線前及格 還沒有卡的課當成及格那一刻排進來 lastReviewedAt 是 null
 */
export async function listGrammarCards(userId: string): Promise<GrammarCard[]> {
  const [cards, passed] = await Promise.all([
    db()
      .select({
        card: koreanCards.cardId,
        state: koreanCards.state,
        step: koreanCards.step,
        intervalDays: koreanCards.intervalDays,
        ease: koreanCards.ease,
        reps: koreanCards.reps,
        lapses: koreanCards.lapses,
        dueAt: koreanCards.dueAt,
        lastReviewedAt: koreanCards.lastReviewedAt,
      })
      .from(koreanCards)
      .where(and(eq(koreanCards.userId, userId), like(koreanCards.cardId, GRAMMAR_CARDS))),
    db()
      .select({ item: koreanProgress.itemId, completedAt: koreanProgress.completedAt })
      .from(koreanProgress)
      .where(and(eq(koreanProgress.userId, userId), like(koreanProgress.itemId, "lesson:grammar-%"), isNotNull(koreanProgress.completedAt))),
  ]);
  const existing: GrammarCard[] = cards
    .filter((row) => findGrammarLesson(lessonOfGrammarCard(row.card) ?? "") !== undefined)
    .map((row) => ({ ...row, state: row.state as CardStage, dueAt: row.dueAt.toISOString(), lastReviewedAt: row.lastReviewedAt.toISOString() }));
  const has = new Set(existing.map((card) => card.card));
  const waiting: GrammarCard[] = passed.flatMap(({ item, completedAt }) => {
    const card = grammarCardId(item.slice("lesson:".length));
    if (has.has(card) || !findGrammarLesson(item.slice("lesson:".length))) return [];
    const { state, step, intervalDays, ease, reps, lapses, dueAt } = passedGrammarCard(completedAt!);
    return [{ card, state, step, intervalDays, ease, reps, lapses, dueAt: dueAt.toISOString(), lastReviewedAt: null }];
  });
  return [...existing, ...waiting];
}

/**
 * 上過的課與練過的跟讀 completedAt 是課第一次及格或跟讀第一次練完的時間 還沒有是 null
 * updatedAt 是最後一次上課或練習的時間 跟讀的 bestScore 是最近一次的自評
 */
export type ProgressRow = { item: string; bestScore: number; attempts: number; completedAt: string | null; updatedAt: string };

const TOPIK_ITEMS = "topik:%";

/** 課程地圖與跟讀用 TOPIK 的列每題一列比較多 另外讀 */
export async function listProgress(userId: string): Promise<ProgressRow[]> {
  return readProgress(userId, false);
}

/** TOPIK 練習的題型 模擬考每題的作答與最高分 */
export async function listTopikProgress(userId: string): Promise<ProgressRow[]> {
  return readProgress(userId, true);
}

async function readProgress(userId: string, topik: boolean): Promise<ProgressRow[]> {
  const rows = await db()
    .select({ item: koreanProgress.itemId, bestScore: koreanProgress.bestScore, attempts: koreanProgress.attempts, completedAt: koreanProgress.completedAt, updatedAt: koreanProgress.updatedAt })
    .from(koreanProgress)
    .where(and(eq(koreanProgress.userId, userId), topik ? like(koreanProgress.itemId, TOPIK_ITEMS) : notLike(koreanProgress.itemId, TOPIK_ITEMS)))
    .orderBy(asc(koreanProgress.itemId));
  return rows.map((row) => ({ ...row, completedAt: row.completedAt?.toISOString() ?? null, updatedAt: row.updatedAt.toISOString() }));
}
