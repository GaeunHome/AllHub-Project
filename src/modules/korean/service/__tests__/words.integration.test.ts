import { and, eq } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { tagged } from "@/dev/test-helpers";
import { koreanCards } from "../../data/schema";
import { nextNewCards, VOCAB_ORDER } from "../../lib/vocab-index";
import { cachedWordCards } from "../cached";
import { listDueCards, listLearnedIds, readSummary } from "../study";
import { syncAnswers, type Answer } from "../sync";
import { setWordKnown } from "../words";

// 站長通過的單字庫頁 已經會了用 korean_cards.known 不改資料表
// 標了的不再排進新單字與複習 取消時學過的回到原本的進度 只是標了才有的列刪掉

const getDb = setupTestDb();

// 台北 12/3 上午 10 點
const NOW = new Date("2026-12-03T02:00:00Z");
const MINUTE = 60_000;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE).toISOString();
const [FIRST, SECOND, THIRD] = VOCAB_ORDER;
const answer = (card: string, rating: Answer["rating"], minutes: number): Answer => ({ card, rating, at: at(minutes) });

const rowOf = async (userId: string, card: string) => (await getDb().select().from(koreanCards).where(and(eq(koreanCards.userId, userId), eq(koreanCards.cardId, card))))[0];
const allRows = () => getDb().select().from(koreanCards);
// 一週後的台北日期 到期的都算進去
const NEXT_WEEK = "2026-12-10";

let alice: string;
let bob: string;

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
});

describe("還沒學的單字標成已經會了", () => {
  it("建一列標了已經會了、還沒複習過的卡：不再當成新單字挑出來，也不在要複習的卡與到期張數裡", async () => {
    expect(await setWordKnown(alice, FIRST, true, NOW)).toBe("marked");

    expect(await rowOf(alice, FIRST)).toMatchObject({ known: true, reps: 0, lapses: 0 });
    const learned = await listLearnedIds(alice);
    expect(learned).toEqual([FIRST]);
    expect(nextNewCards(new Set(learned), 2)).toEqual([SECOND, THIRD]);
    expect(await listDueCards(alice, NEXT_WEEK)).toEqual([]);
    expect((await readSummary(alice)).dueByDay).toEqual({});
  });

  it("標了以後學習首頁的學了幾個照樣算它", async () => {
    await setWordKnown(alice, FIRST, true, NOW);

    expect((await readSummary(alice)).learned).toBe(1);
  });

  it("取消：列刪掉回到還沒學，又照順序排回新單字的第一個", async () => {
    await setWordKnown(alice, FIRST, true, NOW);

    expect(await setWordKnown(alice, FIRST, false, NOW)).toBe("reset");

    expect(await allRows()).toEqual([]);
    expect(nextNewCards(new Set(await listLearnedIds(alice)), 1)).toEqual([FIRST]);
  });

  it("標之前在別的分頁答過、標了以後才送到的作答照樣算進進度，已經會了不變；之後取消就照那次作答的進度複習", async () => {
    await setWordKnown(alice, FIRST, true, NOW);
    await syncAnswers(alice, [answer(FIRST, 4, -5)], new Date(at(2)));

    expect(await rowOf(alice, FIRST)).toMatchObject({ known: true, state: 1, reps: 1, intervalDays: 4 });

    expect(await setWordKnown(alice, FIRST, false, new Date(at(3)))).toBe("restored");
    expect(await rowOf(alice, FIRST)).toMatchObject({ known: false, state: 1, reps: 1, intervalDays: 4 });
  });

  it("重複標兩次跟標一次一樣", async () => {
    await setWordKnown(alice, FIRST, true, NOW);
    const once = await rowOf(alice, FIRST);

    await setWordKnown(alice, FIRST, true, new Date(at(5)));

    expect(await rowOf(alice, FIRST)).toMatchObject({ known: true, reps: 0, state: once.state, dueAt: once.dueAt, lastReviewedAt: once.lastReviewedAt });
  });
});

describe("學過的單字標成已經會了", () => {
  // 新卡按簡單 4 天後到期
  const learn = (userId: string, card = FIRST) => syncAnswers(userId, [answer(card, 4, -10)], NOW);

  it("只換已經會了，間隔複習的進度不動；不在要複習的卡與到期張數裡", async () => {
    await learn(alice);
    const before = await rowOf(alice, FIRST);

    expect(await setWordKnown(alice, FIRST, true, NOW)).toBe("marked");

    const after = await rowOf(alice, FIRST);
    expect(after).toMatchObject({ known: true, state: before.state, step: before.step, intervalDays: before.intervalDays, ease: before.ease, reps: before.reps, lapses: before.lapses, dueAt: before.dueAt, lastReviewedAt: before.lastReviewedAt });
    expect(await listDueCards(alice, NEXT_WEEK)).toEqual([]);
    expect((await readSummary(alice)).dueByDay).toEqual({});
  });

  it("取消：回到原本的進度（列還在），照原本的到期日複習", async () => {
    await learn(alice);
    const before = await rowOf(alice, FIRST);
    await setWordKnown(alice, FIRST, true, NOW);

    expect(await setWordKnown(alice, FIRST, false, NOW)).toBe("restored");

    const after = await rowOf(alice, FIRST);
    expect({ ...after, updatedAt: before.updatedAt }).toEqual(before);
    expect((await listDueCards(alice, NEXT_WEEK)).map((card) => card.card)).toEqual([FIRST]);
    expect(Object.values((await readSummary(alice)).dueByDay)).toEqual([1]);
  });

  it("沒有列的單字取消已經會了：什麼都不寫，還是還沒學", async () => {
    expect(await setWordKnown(alice, FIRST, false, NOW)).toBe("reset");

    expect(await allRows()).toEqual([]);
  });
});

describe("只收詞庫裡現在還有的單字", () => {
  it.each([
    ["拿掉的詞（不在詞庫檔裡）", "w:1"],
    ["文法卡", "g:grammar-ipnida"],
    ["空的", ""],
    ["奇怪的字串", `${FIRST}' or '1'='1`],
  ])("%s：丟出中文的錯誤，什麼都不寫", async (_name, card) => {
    await expect(setWordKnown(alice, card, true, NOW)).rejects.toThrow("找不到這個單字，請重新整理頁面");
    await expect(setWordKnown(alice, card, false, NOW)).rejects.toThrow("找不到這個單字，請重新整理頁面");

    expect(await allRows()).toEqual([]);
  });

  it("取消時也不碰文法卡：同一張表的 g: 列照舊", async () => {
    await getDb().insert(koreanCards).values({ userId: alice, cardId: "g:grammar-ipnida", state: 1, intervalDays: 1, reps: 0, dueAt: NOW, lastReviewedAt: NOW, known: true });

    await expect(setWordKnown(alice, "g:grammar-ipnida", false, NOW)).rejects.toThrow();

    expect(await rowOf(alice, "g:grammar-ipnida")).toMatchObject({ known: true });
  });
});

describe("只動登入者自己的列（IDOR）", () => {
  it("alice 標了，bob 的同一個單字照樣是新單字", async () => {
    await setWordKnown(alice, FIRST, true, NOW);

    expect((await allRows()).map((row) => row.userId)).toEqual([alice]);
    expect(await listLearnedIds(bob)).toEqual([]);
  });

  it("bob 取消同一個單字，alice 標的已經會了不變；bob 自己學過的照樣只改他的", async () => {
    await setWordKnown(alice, FIRST, true, NOW);
    await syncAnswers(bob, [answer(FIRST, 4, -10)], NOW);
    await setWordKnown(bob, FIRST, true, NOW);

    await setWordKnown(bob, FIRST, false, NOW);

    expect(await rowOf(alice, FIRST)).toMatchObject({ known: true, reps: 0 });
    expect(await rowOf(bob, FIRST)).toMatchObject({ known: false, reps: 1 });
  });

  it("bob 標別人學過的單字只建自己的列，alice 的進度不變", async () => {
    await syncAnswers(alice, [answer(FIRST, 4, -10)], NOW);
    const hers = await rowOf(alice, FIRST);

    await setWordKnown(bob, FIRST, true, NOW);

    expect(await rowOf(alice, FIRST)).toEqual(hers);
    expect(await rowOf(bob, FIRST)).toMatchObject({ known: true, reps: 0 });
  });
});

describe("單字庫頁的讀取（快取）", () => {
  it("只有自己的單字卡（不含文法卡），寫狀態、到期時間、已經會了與複習過幾次", async () => {
    await syncAnswers(alice, [answer(FIRST, 4, -10)], NOW);
    await setWordKnown(alice, SECOND, true, NOW);
    await getDb().insert(koreanCards).values({ userId: alice, cardId: "g:grammar-ipnida", state: 1, intervalDays: 1, dueAt: NOW, lastReviewedAt: NOW });
    await setWordKnown(bob, THIRD, true, NOW);

    const cards = await cachedWordCards(alice);

    expect(cards.sort((a, b) => a.card.localeCompare(b.card))).toEqual(
      [
        { card: FIRST, state: 1, dueAt: new Date(Date.parse(at(-10)) + 4 * 24 * 60 * MINUTE).toISOString(), known: false, reps: 1 },
        { card: SECOND, state: 0, dueAt: NOW.toISOString(), known: true, reps: 0 },
      ].sort((a, b) => a.card.localeCompare(b.card)),
    );
  });

  it("每人一份（使用者 id 是參數），標 korean:cards，效期是 db", async () => {
    await cachedWordCards(alice);

    expect([...new Set(tagged())]).toEqual(["korean:cards"]);
    expect(vi.mocked(cacheLife)).toHaveBeenCalledWith("db");
  });
});
