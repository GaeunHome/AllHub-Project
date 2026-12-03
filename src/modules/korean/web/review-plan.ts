import "server-only";
import { EXTRA_NEW } from "../lib/rules";
import { fileOfCard, isKnownCard, nextNewCards } from "../lib/vocab-index";
import type { SyncedCard } from "../service/sync";

// 這一輪要複習哪些卡 伺服器挑好 卡片內容由瀏覽器載入要用的那幾個檔

export type ReviewMode = "all" | "new" | "extra";

export type ReviewPlan = { due: SyncedCard[]; fresh: string[]; files: string[] };

export function reviewMode(value: string | string[] | undefined): ReviewMode {
  return value === "new" || value === "extra" ? value : "all";
}

/** freshLeft 是今天還能學幾個新的 extra 是做完今天的量之後再學幾個 */
export function reviewPlan({ mode, due, learned, freshLeft }: { mode: ReviewMode; due: SyncedCard[]; learned: readonly string[]; freshLeft: number }): ReviewPlan {
  const learnedSet = new Set(learned);
  // 拿掉的詞不再出現 進度留在資料庫
  const dueCards = mode === "all" ? due.filter((card) => isKnownCard(card.card)) : [];
  const fresh = nextNewCards(learnedSet, mode === "extra" ? EXTRA_NEW : freshLeft);
  const files = [...new Set([...dueCards.map((card) => card.card), ...fresh].map((id) => fileOfCard(id)).filter((file): file is string => file !== undefined))];
  return { due: dueCards, fresh, files };
}
