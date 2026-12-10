import { taipeiDateKey } from "@/core/time";
import type { CardStage } from "./srs";

// 文法複習的形狀與規則 伺服器與畫面共用 及格的文法課一課一張卡 存在 korean_cards

const PREFIX = "g:";

export const grammarCardId = (lessonId: string) => `${PREFIX}${lessonId}`;

/** 不是文法卡回 null */
export const lessonOfGrammarCard = (card: string): string | null => (card.startsWith(PREFIX) ? card.slice(PREFIX.length) : null);

/** 每天最多複習幾課 到期但超過的排到之後 站長的決定 */
export const GRAMMAR_DAILY = 5;

/** 一課考幾題 */
export const GRAMMAR_QUESTIONS = 3;

/** 照這張卡複習過幾次輪著挑 下次換別的題目 全部輪過才重複 */
export function pickGrammarItems<T>(items: readonly T[], reps: number, count = GRAMMAR_QUESTIONS): T[] {
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, i) => items[(reps * count + i) % items.length]);
}

/** 還沒有卡的及格課也是一張 當成及格那一刻排進來 lastReviewedAt 是 null */
export type GrammarCard = { card: string; state: CardStage; step: number; intervalDays: number; ease: number; reps: number; lapses: number; dueAt: string; lastReviewedAt: string | null };

const reviewedOn = (card: GrammarCard, day: string) => card.reps > 0 && card.lastReviewedAt !== null && taipeiDateKey(new Date(card.lastReviewedAt)) === day;

/** 到期日照台北日期 最早到期的先 今天已經複習過的課也算進上限 */
export function grammarDueToday(cards: readonly GrammarCard[], today: string, daily = GRAMMAR_DAILY): GrammarCard[] {
  const left = daily - cards.filter((card) => reviewedOn(card, today)).length;
  return cards
    .filter((card) => taipeiDateKey(new Date(card.dueAt)) <= today)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.card.localeCompare(b.card))
    .slice(0, Math.max(0, left));
}
