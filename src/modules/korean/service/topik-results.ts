import { findPaper, miniItems, paperItems, sheetOf, TOPIK_PAPERS, type TopikItem } from "../lib/topik";
import { MINI_PAPER_ID, parseTopikItem, scoreSheet, topikLevel, type SheetScore, type TopikLevel, type TopikTypeId } from "../lib/topik-rules";
import type { ProgressRow } from "./study";

// TOPIK 練習的首頁與成績頁 從進度表的列算出成績 列是頁面從快取讀好傳進來的 這裡不查資料庫

export const MINI_TITLE = "迷你模擬考";

export const paperTitle = (paper: string) => (paper === MINI_PAPER_ID ? MINI_TITLE : (findPaper(paper)?.title ?? paper));

/** 一份卷子 最高分是總分最高的那一次 latestAt 是最近一次交卷的時間 */
export type PaperRecord = { paper: string; attempts: number; latestAt: string; best: { listen: number; read: number; total: number; level: TopikLevel } };

export function paperRecords(rows: readonly ProgressRow[]): Map<string, PaperRecord> {
  const records = new Map<string, PaperRecord>();
  const listen = new Map<string, ProgressRow>();
  for (const row of rows) {
    const ref = parseTopikItem(row.item);
    if (ref?.kind === "best" && ref.section === "listen") listen.set(ref.paper, row);
  }
  for (const row of rows) {
    const ref = parseTopikItem(row.item);
    const first = ref?.kind === "best" && ref.section === "read" ? listen.get(ref.paper) : undefined;
    if (!ref || ref.kind !== "best" || !first) continue;
    const total = first.bestScore + row.bestScore;
    records.set(ref.paper, { paper: ref.paper, attempts: first.attempts, latestAt: first.updatedAt, best: { listen: first.bestScore, read: row.bestScore, total, level: topikLevel(total) } });
  }
  return records;
}

/** 最近一次交卷 items 是那一份的題目 chosen 是每題選了第幾個 */
export type LatestAttempt = { paper: string; title: string; at: string; items: TopikItem[]; chosen: Record<string, number>; score: SheetScore; record: PaperRecord };

/** 沒指定卷子時是所有卷子裡最近交的那一份 每題的列跟最高分的列同一次寫入 時間一樣 */
export function latestAttempt(rows: readonly ProgressRow[], paper?: string): LatestAttempt | null {
  const records = [...paperRecords(rows).values()];
  const record = paper ? records.find((item) => item.paper === paper) : records.sort((a, b) => b.latestAt.localeCompare(a.latestAt))[0];
  if (!record) return null;
  const chosen: Record<string, number> = {};
  for (const row of rows) {
    const ref = parseTopikItem(row.item);
    if (ref?.kind === "answer" && ref.paper === record.paper && row.updatedAt === record.latestAt) chosen[ref.question] = row.bestScore;
  }
  const found = record.paper === MINI_PAPER_ID ? null : findPaper(record.paper);
  const items = record.paper === MINI_PAPER_ID ? miniItems(Object.keys(chosen)) : found ? paperItems(found) : [];
  if (items.length === 0) return null;
  return { paper: record.paper, title: paperTitle(record.paper), at: record.latestAt, items, chosen, score: scoreSheet(sheetOf(items), chosen), record };
}

/** 題型練習最近一次的答對率 還沒練的沒有 */
export function typeRates(rows: readonly ProgressRow[]): Map<TopikTypeId, number> {
  const rates = new Map<TopikTypeId, number>();
  for (const row of rows) {
    const ref = parseTopikItem(row.item);
    if (ref?.kind === "type") rates.set(ref.type, row.bestScore);
  }
  return rates;
}

/** 首頁列出的考卷 完整的排前面 */
export const listedPapers = () => [...TOPIK_PAPERS].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "full" ? -1 : 1));
