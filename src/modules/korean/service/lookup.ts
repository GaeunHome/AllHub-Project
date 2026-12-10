import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/core/db";
import { koreanCards } from "../data/schema";
import { cleanWord } from "../lib/lemma";
import { NEW_CARD } from "../lib/srs";
import { exampleSource, LEVEL_LABELS } from "../lib/vocab";
import { isKnownCard } from "../lib/vocab-index";
import { findInVocab } from "../lib/vocab-lookup";

// YouTube 觀看頁查字幕裡的單字 經 /api/korean/lookup 與 /api/korean/cards 用 模組之間不 import
// userId 一律是登入者 只讀寫自己的卡

/** 給畫面的一個詞條 inReview 是自己已經有這張卡 標了已經會了的也算 */
export type LookupEntry = {
  id: string;
  ko: string;
  pron: string;
  pos: string;
  level: string;
  zh: string;
  example: { ko: string; zh: string; source: string } | null;
  inReview: boolean;
};

export type LookupResult = { word: string; entries: LookupEntry[] };

export async function lookupWord(userId: string, query: string): Promise<LookupResult> {
  const word = cleanWord(query);
  const found = await findInVocab(word);
  const ids = found.map((entry) => entry.id);
  const mine =
    ids.length === 0
      ? []
      : await db()
          .select({ card: koreanCards.cardId })
          .from(koreanCards)
          .where(and(eq(koreanCards.userId, userId), inArray(koreanCards.cardId, ids)));
  const inReview = new Set(mine.map((row) => row.card));
  return {
    word,
    entries: found.map((entry) => ({
      id: entry.id,
      ko: entry.ko,
      pron: entry.pron,
      pos: entry.pos,
      level: LEVEL_LABELS[entry.level],
      zh: entry.zh,
      example: entry.ex ? { ko: entry.ex.ko, zh: entry.ex.zh, source: exampleSource(entry.ex) } : null,
      inReview: inReview.has(entry.id),
    })),
  };
}

/** unknown 是不認得的卡 只收詞庫裡沒拿掉的單字 文法卡不行 */
export type AddResult = "added" | "exists" | "unknown";

// 沒作答過 之後送來的作答都要收 瀏覽器的時鐘比伺服器慢也不會被當成重送
const NEVER_REVIEWED = new Date(0);

/**
 * 加進單字複習 是學習中的新卡 現在就到期 不算今天的新單字
 * 已經有卡的不動 標了已經會了的也一樣
 */
export async function addReviewCard(userId: string, cardId: string, now = new Date()): Promise<AddResult> {
  if (!cardId.startsWith("w:") || !isKnownCard(cardId)) return "unknown";
  const { state, step, intervalDays, ease, reps, lapses } = NEW_CARD;
  const inserted = await db()
    .insert(koreanCards)
    .values({ userId, cardId, state, step, intervalDays, ease, reps, lapses, dueAt: now, lastReviewedAt: NEVER_REVIEWED })
    .onConflictDoNothing({ target: [koreanCards.userId, koreanCards.cardId] })
    .returning({ card: koreanCards.cardId });
  return inserted.length > 0 ? "added" : "exists";
}
