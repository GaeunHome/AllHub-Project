import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { koreanTags } from "./cache-tags";
import type { GrammarCard } from "../lib/grammar-review";
import { listDueCards, listGrammarCards, listLearnedIds, listProgress, listTopikProgress, readSummary, type ProgressRow, type StudySummary } from "./study";
import type { SyncedCard } from "./sync";
import { listWordCards, type WordCard } from "./words";

// 只給頁面用 userId 是頁面從 session 拿到的登入者
// 今天由頁面用目前的台北日期算好再傳進來 過了午夜不會多算一天

/** 首頁卡片與學習首頁共用 */
export async function cachedSummary(userId: string): Promise<StudySummary> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.cards, koreanTags.days, koreanTags.settings);
  return readSummary(userId);
}

/** today 是台北日期 換日就是另一份快取 */
export async function cachedDueCards(userId: string, today: string): Promise<SyncedCard[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.cards);
  return listDueCards(userId, today);
}

export async function cachedLearnedIds(userId: string): Promise<string[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.cards);
  return listLearnedIds(userId);
}

/** 單字庫頁 標了已經會了的也在裡面 */
export async function cachedWordCards(userId: string): Promise<WordCard[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.cards);
  return listWordCards(userId);
}

/** 課程地圖與課的頁面共用 */
export async function cachedProgress(userId: string): Promise<ProgressRow[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.progress);
  return listProgress(userId);
}

/** TOPIK 練習的首頁與成績頁共用 */
export async function cachedTopikProgress(userId: string): Promise<ProgressRow[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.progress);
  return listTopikProgress(userId);
}

/** 文法複習 讀了卡片與課的進度 還沒有卡的及格課也算 */
export async function cachedGrammarCards(userId: string): Promise<GrammarCard[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(koreanTags.cards, koreanTags.progress);
  return listGrammarCards(userId);
}
