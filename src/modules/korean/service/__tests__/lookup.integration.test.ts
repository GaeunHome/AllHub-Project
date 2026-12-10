import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { koreanCards, koreanDays } from "../../data/schema";
import { cachedDueCards, cachedLearnedIds } from "../cached";
import { addReviewCard, lookupWord } from "../lookup";
import { syncAnswers } from "../sync";

const getDb = setupTestDb();

// 台北 12/3 上午 10 點
const NOW = new Date("2026-12-03T02:00:00Z");
// 공부하다 與 공부 的詞條編號
const STUDY_VERB = "w:23394";
const STUDY_NOUN = "w:36672";

const cardOf = async (userId: string, card: string) => (await getDb().select().from(koreanCards).where(and(eq(koreanCards.userId, userId), eq(koreanCards.cardId, card))))[0];

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("查單字加進單字複習", () => {
  it("加進來的卡是學習中、現在到期，複習頁今天就排得到；不算學過的新單字以外的東西", async () => {
    expect(await addReviewCard(alice, STUDY_VERB, NOW)).toBe("added");

    const card = await cardOf(alice, STUDY_VERB);
    expect(card).toMatchObject({ state: 0, step: 0, reps: 0, lapses: 0, intervalDays: 0, known: false });
    expect(card.dueAt.toISOString()).toBe(NOW.toISOString());
    expect((await cachedDueCards(alice, "2026-12-03")).map((due) => due.card)).toEqual([STUDY_VERB]);
    expect(await cachedLearnedIds(alice)).toEqual([STUDY_VERB]);
    expect(await cachedLearnedIds(bob)).toEqual([]);
  });

  it("加進來後第一次複習：照學習中的卡算，記一題複習，不算今天的新單字", async () => {
    await addReviewCard(alice, STUDY_VERB, NOW);

    const result = await syncAnswers(alice, [{ card: STUDY_VERB, rating: 3, at: new Date(NOW.getTime() + 60_000).toISOString() }], new Date(NOW.getTime() + 120_000));

    expect(result).toMatchObject({ saved: 1, skipped: 0, rejected: 0 });
    expect(await cardOf(alice, STUDY_VERB)).toMatchObject({ state: 0, step: 1, reps: 1 });
    expect(await getDb().select({ reviews: koreanDays.reviews, newCards: koreanDays.newCards }).from(koreanDays).where(eq(koreanDays.userId, alice))).toEqual([{ reviews: 1, newCards: 0 }]);
  });

  it("瀏覽器的時鐘比伺服器慢一點：加進來之後馬上複習的那一題照樣收", async () => {
    await addReviewCard(alice, STUDY_VERB, NOW);

    const result = await syncAnswers(alice, [{ card: STUDY_VERB, rating: 3, at: new Date(NOW.getTime() - 30_000).toISOString() }], NOW);

    expect(result.saved).toBe(1);
  });

  it("同一張卡加兩次：第二次回 exists、不改那一列", async () => {
    await addReviewCard(alice, STUDY_VERB, NOW);
    const first = await cardOf(alice, STUDY_VERB);

    expect(await addReviewCard(alice, STUDY_VERB, new Date(NOW.getTime() + 86_400_000))).toBe("exists");
    expect(await cardOf(alice, STUDY_VERB)).toEqual(first);
  });

  it("不是詞庫裡的單字 id 回 unknown，什麼都沒寫入", async () => {
    for (const card of ["w:0", "g:grammar-ida", STUDY_VERB.replace("w:", "x:")]) expect(await addReviewCard(alice, card, NOW)).toBe("unknown");
    expect(await getDb().select().from(koreanCards)).toEqual([]);
  });

  it("查詢：照順序列出詞庫裡的詞，標出自己已經在複習裡的", async () => {
    await addReviewCard(bob, STUDY_NOUN, NOW);
    await addReviewCard(alice, STUDY_VERB, NOW);

    const result = await lookupWord(alice, "공부했어요.");

    expect(result.word).toBe("공부했어요");
    expect(result.entries.map((entry) => [entry.id, entry.inReview])).toEqual([
      [STUDY_VERB, true],
      [STUDY_NOUN, false],
    ]);
  });
});
