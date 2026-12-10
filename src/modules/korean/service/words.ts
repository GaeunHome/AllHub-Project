import "server-only";
import { and, eq, like, sql } from "drizzle-orm";
import { db } from "@/core/db";
import { lockUserRow } from "@/core/db/users";
import { koreanCards } from "../data/schema";
import { NEW_CARD, type CardStage } from "../lib/srs";
import { isKnownCard } from "../lib/vocab-index";
import { KoreanUserError } from "./errors";

// 單字庫頁 已經會了用 korean_cards.known 不改資料表
// userId 一律是登入者 卡片 id 只決定是哪一個字 跟 userId 一起當主鍵 寫不到別人的列

/** 單字庫頁每一列的狀態 沒有列的是還沒學 reps 是 0 的是只標了已經會了 還沒複習過 */
export type WordCard = { card: string; state: CardStage; dueAt: string; known: boolean; reps: number };

/** marked 標了 restored 取消後回到原本的進度 reset 取消後回到還沒學 */
export type KnownChange = "marked" | "restored" | "reset";

// 文法卡跟單字卡放在同一張表 單字庫頁只看單字
const WORD_CARDS = "w:%";

export async function listWordCards(userId: string): Promise<WordCard[]> {
  const rows = await db()
    .select({ card: koreanCards.cardId, state: koreanCards.state, dueAt: koreanCards.dueAt, known: koreanCards.known, reps: koreanCards.reps })
    .from(koreanCards)
    .where(and(eq(koreanCards.userId, userId), like(koreanCards.cardId, WORD_CARDS)));
  return rows.map((row) => ({ ...row, state: row.state as CardStage, dueAt: row.dueAt.toISOString() }));
}

// 標了才建的列還沒作答過 之後才送到的作答都要算 所以上次作答的時間放最早
const NOT_REVIEWED = new Date(0);

/**
 * 標了已經會了的卡不再排進新單字與複習 學過的只換 known 進度留著
 * 取消時只是標了才有的列刪掉回到還沒學 學過的回到原本的進度
 */
export async function setWordKnown(userId: string, cardId: string, known: boolean, now = new Date()): Promise<KnownChange> {
  if (!isKnownCard(cardId)) throw new KoreanUserError("找不到這個單字，請重新整理頁面");
  const own = and(eq(koreanCards.userId, userId), eq(koreanCards.cardId, cardId));
  return db().transaction(async (tx) => {
    // 跟同步作答排隊 兩邊同時寫同一張卡也不會蓋掉對方
    await lockUserRow(tx, userId, "no key update");
    if (known) {
      const { state, step, intervalDays, ease, reps, lapses } = NEW_CARD;
      await tx
        .insert(koreanCards)
        .values({ userId, cardId, state, step, intervalDays, ease, reps, lapses, dueAt: now, lastReviewedAt: NOT_REVIEWED, known: true })
        .onConflictDoUpdate({ target: [koreanCards.userId, koreanCards.cardId], set: { known: true, updatedAt: sql`now()` } });
      return "marked";
    }
    const removed = await tx
      .delete(koreanCards)
      .where(and(own, eq(koreanCards.known, true), eq(koreanCards.reps, 0)))
      .returning({ card: koreanCards.cardId });
    if (removed.length > 0) return "reset";
    const restored = await tx.update(koreanCards).set({ known: false, updatedAt: sql`now()` }).where(own).returning({ card: koreanCards.cardId });
    return restored.length > 0 ? "restored" : "reset";
  });
}
