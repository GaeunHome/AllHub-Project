import { daysBetweenKeys, taipeiDateKey } from "@/core/time";
import type { VocabEntry } from "../lib/vocab";
import type { WordCard } from "../service/words";

// 單字庫頁的篩選 分頁與每一列的狀態 瀏覽器用 不 import 詞庫的索引

export type WordFilter = "all" | "new" | "learning" | "known";

export const WORD_FILTERS: readonly { id: WordFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "new", label: "還沒學" },
  { id: "learning", label: "學習中" },
  { id: "known", label: "已經會了" },
];

export const WORDS_PER_PAGE = 50;

/** 沒有列是還沒學 有列沒標已經會了的都算學習中 */
function filterOf(card: WordCard | undefined): Exclude<WordFilter, "all"> {
  if (!card) return "new";
  return card.known ? "known" : "learning";
}

/** 輸入法可能給拆開的韓文字母 比對前先合成 */
const normalized = (text: string) => text.normalize("NFC").trim();

/** 搜尋韓文或中文 照詞庫的順序 */
export function filterWords(entries: readonly VocabEntry[], cards: ReadonlyMap<string, WordCard>, { query, filter }: { query: string; filter: WordFilter }): VocabEntry[] {
  const needle = normalized(query);
  return entries.filter((entry) => (filter === "all" || filterOf(cards.get(entry.id)) === filter) && (needle === "" || entry.ko.includes(needle) || entry.zh.includes(needle)));
}

export type WordPage<T> = { items: T[]; page: number; pages: number; from: number; to: number; total: number };

/** from to 是這一頁的第幾個到第幾個 從 1 算 頁數超過時退回最後一頁 */
export function pageOf<T>(list: readonly T[], page: number, size = WORDS_PER_PAGE): WordPage<T> {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  const items = list.slice(start, start + size);
  return { items, page: current, pages, from: items.length > 0 ? start + 1 : 0, to: start + items.length, total: list.length };
}

/** 每一列的狀態 複習中的照台北日期寫下次 已經過期的也是今天 */
export function wordStatus(card: WordCard | undefined, today: string): string {
  if (!card) return "還沒學";
  if (card.known) return "已經會了";
  if (card.state !== 1) return "學習中";
  const days = daysBetweenKeys(today, taipeiDateKey(new Date(card.dueAt)));
  if (days <= 0) return "下次：今天";
  return days === 1 ? "下次：明天" : `下次：${days} 天後`;
}

/**
 * 按了已經會了先換好畫面 跟伺服器的 setWordKnown 同一套
 * 還沒學的標上多一列 只是標了才有的列取消時拿掉 學過的只換 known
 */
export function withKnown(cards: readonly WordCard[], id: string, known: boolean, now: Date): WordCard[] {
  const current = cards.find((card) => card.card === id);
  if (!current) return known ? [...cards, { card: id, state: 0, dueAt: now.toISOString(), known: true, reps: 0 }] : [...cards];
  if (!known && current.known && current.reps === 0) return cards.filter((card) => card !== current);
  return cards.map((card) => (card === current ? { ...card, known } : card));
}
