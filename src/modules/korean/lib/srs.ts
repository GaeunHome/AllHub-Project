// 間隔複習 SM-2 系 瀏覽器算按鈕下面的時間 伺服器照作答時間重算後寫進資料庫 兩邊用同一份
// 公式公開 每一步都能手算 測試照手算的天數寫

/** 0 學習中 1 複習 2 重新學習 跟資料庫的 korean_cards.state 一樣 */
export type CardStage = 0 | 1 | 2;

/** 1 再一次 2 困難 3 記得 4 簡單 */
export type Rating = 1 | 2 | 3 | 4;

export const RATINGS: readonly Rating[] = [1, 2, 3, 4];

export type CardState = {
  state: CardStage;
  step: number;
  intervalDays: number;
  /** 熟練度 × 1000 */
  ease: number;
  reps: number;
  lapses: number;
  dueAt: Date;
};

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** 學習中的步驟 單位是分鐘 */
export const LEARNING_STEPS = [1, 10] as const;
export const RELEARNING_STEPS = [10] as const;
export const GRADUATING_DAYS = 1;
export const EASY_DAYS = 4;
export const START_EASE = 2500;
export const MIN_EASE = 1300;
const EASE_DROP_LAPSE = 200;
const EASE_DROP_HARD = 150;
const EASE_BONUS_EASY = 150;
const HARD_FACTOR = 1.2;
const EASY_FACTOR = 1.3;
/** 忘記後重新學習完的間隔 */
const LAPSE_DAYS = 1;

/** 還沒學過的卡 到期時間沒有意義 由第一次作答決定 */
export const NEW_CARD: CardState = { state: 0, step: 0, intervalDays: 0, ease: START_EASE, reps: 0, lapses: 0, dueAt: new Date(0) };

const afterMinutes = (now: Date, minutes: number) => new Date(now.getTime() + minutes * MINUTE_MS);
const afterDays = (now: Date, days: number) => new Date(now.getTime() + days * DAY_MS);

function graduate(card: CardState, days: number, now: Date): CardState {
  return { ...card, state: 1, step: 0, intervalDays: days, dueAt: afterDays(now, days) };
}

/** 學習中與重新學習 照步驟走 熟練度不變 */
function stepThrough(card: CardState, rating: Rating, now: Date): CardState {
  const relearning = card.state === 2;
  const steps: readonly number[] = relearning ? RELEARNING_STEPS : LEARNING_STEPS;
  const step = Math.min(card.step, steps.length - 1);
  if (rating === 1) return { ...card, step: 0, dueAt: afterMinutes(now, steps[0]) };
  if (rating === 2) {
    // 第一步按困難是前兩步的平均 其他步驟重來一次
    const next = step === 0 && steps.length > 1 ? Math.round((steps[0] + steps[1]) / 2) : steps[step];
    return { ...card, step, dueAt: afterMinutes(now, next) };
  }
  if (rating === 4) return graduate(card, relearning ? card.intervalDays + 1 : EASY_DAYS, now);
  if (step + 1 < steps.length) return { ...card, step: step + 1, dueAt: afterMinutes(now, steps[step + 1]) };
  return graduate(card, relearning ? Math.max(LAPSE_DAYS, card.intervalDays) : GRADUATING_DAYS, now);
}

/** 複習 間隔至少比上次多一天 */
function review(card: CardState, rating: Rating, now: Date): CardState {
  const longer = (days: number) => Math.max(card.intervalDays + 1, Math.round(days));
  if (rating === 1) {
    return { ...card, state: 2, step: 0, intervalDays: LAPSE_DAYS, lapses: card.lapses + 1, ease: Math.max(MIN_EASE, card.ease - EASE_DROP_LAPSE), dueAt: afterMinutes(now, RELEARNING_STEPS[0]) };
  }
  const factor = card.ease / 1000;
  if (rating === 2) {
    const days = longer(card.intervalDays * HARD_FACTOR);
    return { ...card, intervalDays: days, ease: Math.max(MIN_EASE, card.ease - EASE_DROP_HARD), dueAt: afterDays(now, days) };
  }
  if (rating === 3) {
    const days = longer(card.intervalDays * factor);
    return { ...card, intervalDays: days, dueAt: afterDays(now, days) };
  }
  const days = longer(card.intervalDays * factor * EASY_FACTOR);
  return { ...card, intervalDays: days, ease: card.ease + EASE_BONUS_EASY, dueAt: afterDays(now, days) };
}

export function nextCard(card: CardState, rating: Rating, now: Date): CardState {
  const next = card.state === 1 ? review(card, rating, now) : stepThrough(card, rating, now);
  return { ...next, reps: card.reps + 1 };
}

/** 文法複習沒有四個按鈕 1 忘記 2 困難 3 記得 照第一次答對幾題算 */
export type GrammarRating = 1 | 2 | 3;

/** 全對是記得 錯一題是困難 錯兩題以上是忘記 */
export function grammarRating(right: number, total: number): GrammarRating {
  const wrong = total - right;
  return wrong <= 0 ? 3 : wrong === 1 ? 2 : 1;
}

/** 課及格了就是會了 直接當成畢業的複習卡 不走單字的分鐘步驟 */
export const passedGrammarCard = (passedAt: Date): CardState => ({ ...NEW_CARD, state: 1, intervalDays: GRADUATING_DAYS, dueAt: afterDays(passedAt, GRADUATING_DAYS) });

/** 忘記的課隔天再考 同一輪答錯的題目已經在最後再出一次 不用 10 分鐘後再出 */
export function nextGrammarCard(card: CardState, rating: GrammarRating, now: Date): CardState {
  if (rating !== 1) return nextCard({ ...card, state: 1 }, rating, now);
  return { ...card, state: 1, step: 0, intervalDays: LAPSE_DAYS, ease: Math.max(MIN_EASE, card.ease - EASE_DROP_LAPSE), lapses: card.lapses + 1, reps: card.reps + 1, dueAt: afterDays(now, LAPSE_DAYS) };
}

/** 四個按鈕各自多久後再出現 單位是毫秒 */
export function previewDelays(card: CardState, now: Date): number[] {
  return RATINGS.map((rating) => nextCard(card, rating, now).dueAt.getTime() - now.getTime());
}

/** 學習中的卡要在同一輪再出現 複習畢業的才算這一輪做完 */
export const staysInSession = (card: CardState): boolean => card.state !== 1;

export function describeDelay(ms: number): string {
  const minutes = Math.round(ms / MINUTE_MS);
  if (minutes < 60) return `${Math.max(1, minutes)} 分鐘`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} 小時`;
  const days = Math.round(ms / DAY_MS);
  if (days < 30) return `${days} 天`;
  if (days < 365) return `${Math.round(days / 30)} 個月`;
  return `${Math.round(days / 36.5) / 10} 年`;
}
