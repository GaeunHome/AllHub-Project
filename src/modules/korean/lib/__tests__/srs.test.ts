import { describe, expect, it } from "vitest";
import { NEW_CARD, describeDelay, grammarRating, nextCard, nextGrammarCard, passedGrammarCard, previewDelays, type CardState, type GrammarRating, type Rating } from "../srs";

// SM-2 的公式公開 每一步都從輸入手算 間隔天數照 Math.round
// 學習中的步驟 1 分鐘 10 分鐘 畢業 1 天 簡單 4 天 熟練度 2.5 起 最低 1.3 忘記時重新學習 10 分鐘

const START = new Date("2026-12-01T01:00:00Z");
const MINUTE = 60_000;
const DAY = 86_400_000;

/** 照順序作答 每次都在上一張的到期時間作答 回傳每一步的結果 */
function answer(ratings: Rating[], from: CardState = NEW_CARD, start = START) {
  let card = from;
  let now = start;
  return ratings.map((rating) => {
    card = nextCard(card, rating, now);
    const delay = card.dueAt.getTime() - now.getTime();
    now = card.dueAt;
    return { state: card.state, step: card.step, interval: card.intervalDays, ease: card.ease, reps: card.reps, lapses: card.lapses, delay };
  });
}

describe("SM-2 的間隔", () => {
  it("新卡按記得兩次：1 分鐘後的第二步是 10 分鐘，再按記得畢業成 1 天", () => {
    const [first, second] = answer([3, 3]);

    expect(first).toMatchObject({ state: 0, step: 1, delay: 10 * MINUTE, reps: 1 });
    expect(second).toMatchObject({ state: 1, interval: 1, delay: DAY, ease: 2500, reps: 2 });
  });

  it("畢業後一直按記得：1 → 3 → 8 → 20 天（間隔 × 2.5 四捨五入）", () => {
    const steps = answer([3, 3, 3, 3, 3]);

    expect(steps.slice(1).map((step) => step.interval)).toEqual([1, 3, 8, 20]);
    expect(steps.at(-1)!.delay).toBe(20 * DAY);
  });

  it("新卡按簡單直接畢業成 4 天", () => {
    expect(answer([4])[0]).toMatchObject({ state: 1, interval: 4, delay: 4 * DAY, ease: 2500 });
  });

  it("學習中按再一次回到第一步 1 分鐘；第一步按困難是 1 與 10 分鐘的平均 6 分鐘", () => {
    const [again] = answer([3, 1]).slice(1);

    expect(again).toMatchObject({ state: 0, step: 0, delay: MINUTE });
    expect(answer([2])[0]).toMatchObject({ state: 0, step: 0, delay: 6 * MINUTE });
  });

  it("忘記一次後再記得：熟練度 2.5 → 2.3、進重新學習 10 分鐘，記得後 1 天，再記得 1 × 2.3 → 2 天", () => {
    const review: CardState = { ...NEW_CARD, state: 1, intervalDays: 8, ease: 2500, reps: 4, dueAt: START };
    const [lapse, relearned, next] = answer([1, 3, 3], review);

    expect(lapse).toMatchObject({ state: 2, step: 0, ease: 2300, lapses: 1, delay: 10 * MINUTE });
    expect(relearned).toMatchObject({ state: 1, interval: 1, delay: DAY });
    expect(next).toMatchObject({ state: 1, interval: 2, ease: 2300 });
  });

  it("複習中按困難：間隔 × 1.2（8 → 10 天），熟練度減 0.15；按簡單：間隔 × 熟練度 × 1.3（8 → 26 天），熟練度加 0.15", () => {
    const review: CardState = { ...NEW_CARD, state: 1, intervalDays: 8, ease: 2500, reps: 4, dueAt: START };

    expect(answer([2], review)[0]).toMatchObject({ interval: 10, ease: 2350, delay: 10 * DAY });
    expect(answer([4], review)[0]).toMatchObject({ interval: 26, ease: 2650, delay: 26 * DAY });
  });

  it("間隔至少比上次多 1 天：間隔 1 天按困難（1 × 1.2 → 1）還是 2 天", () => {
    const review: CardState = { ...NEW_CARD, state: 1, intervalDays: 1, ease: 2500, reps: 2, dueAt: START };

    expect(answer([2], review)[0]).toMatchObject({ interval: 2 });
  });

  it("熟練度最低 1.3：1.4 忘記一次是 1.3，不是 1.2", () => {
    const review: CardState = { ...NEW_CARD, state: 1, intervalDays: 30, ease: 1400, reps: 9, dueAt: START };

    expect(answer([1], review)[0]).toMatchObject({ ease: 1300, lapses: 1 });
  });
});

describe("按鈕下面寫多久後再出現", () => {
  it("新卡：再一次 1 分鐘、困難 6 分鐘、記得 10 分鐘、簡單 4 天", () => {
    expect(previewDelays(NEW_CARD, START).map(describeDelay)).toEqual(["1 分鐘", "6 分鐘", "10 分鐘", "4 天"]);
  });

  it("間隔 1 天的複習卡：再一次 10 分鐘、困難 2 天、記得 3 天、簡單 3 天", () => {
    const review: CardState = { ...NEW_CARD, state: 1, intervalDays: 1, ease: 2500, reps: 2, dueAt: START };

    expect(previewDelays(review, START).map(describeDelay)).toEqual(["10 分鐘", "2 天", "3 天", "3 天"]);
  });

  it("超過 30 天寫幾個月", () => {
    expect(describeDelay(75 * DAY)).toBe("3 個月");
  });
});

describe("文法複習：及格的課直接是複習卡 照第一次答對幾題自動評分（站長通過的規劃）", () => {
  /** 每次都在上一次的到期時間複習 */
  function review(ratings: GrammarRating[], from: CardState) {
    let card = from;
    let now = from.dueAt;
    return ratings.map((rating) => {
      card = nextGrammarCard(card, rating, now);
      const delay = card.dueAt.getTime() - now.getTime();
      now = card.dueAt;
      return { state: card.state, interval: card.intervalDays, ease: card.ease, reps: card.reps, lapses: card.lapses, delay };
    });
  }

  it("一課 3 題：全對是記得、錯 1 題是困難、錯 2 題以上是忘記", () => {
    expect([3, 2, 1, 0].map((right) => grammarRating(right, 3))).toEqual([3, 2, 1, 1]);
  });

  it("及格那一刻排進來：已經是複習、間隔 1 天，隔天第一次複習", () => {
    const card = passedGrammarCard(START);

    expect(card).toMatchObject({ state: 1, intervalDays: 1, ease: 2500, reps: 0, lapses: 0 });
    expect(card.dueAt.getTime() - START.getTime()).toBe(DAY);
  });

  it("一直記得：1 → 3 → 8 → 20 天，跟單字畢業後一樣", () => {
    expect(review([3, 3, 3], passedGrammarCard(START)).map((step) => step.interval)).toEqual([3, 8, 20]);
  });

  it("困難：1 × 1.2 → 至少多 1 天是 2 天，熟練度減 0.15", () => {
    expect(review([2], passedGrammarCard(START))[0]).toMatchObject({ state: 1, interval: 2, ease: 2350, delay: 2 * DAY });
  });

  it("忘記：熟練度 2.5 → 2.3、隔天再複習，不走單字的 10 分鐘重新學習；再記得是 1 × 2.3 → 2 天", () => {
    const [lapse, next] = review([1, 3], { ...passedGrammarCard(START), intervalDays: 8, reps: 3, dueAt: START });

    expect(lapse).toMatchObject({ state: 1, interval: 1, ease: 2300, lapses: 1, reps: 4, delay: DAY });
    expect(next).toMatchObject({ state: 1, interval: 2, ease: 2300 });
  });
});
