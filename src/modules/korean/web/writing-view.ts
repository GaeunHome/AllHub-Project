import { parseWritingItem, typeOfPrompt, type WritingTypeId } from "../lib/writing-rules";
import type { ProgressRow } from "../service/study";

// 寫作首頁與練習頁從進度列算出要顯示的 伺服器算繪時用 純函式

/** 一題最近一次的自評 length 是最近一次交卷的字數除以 10 */
export type WritingRecord = { score: number; at: string; attempts: number; length: number | null };

export function writingRecords(rows: readonly ProgressRow[]): Map<string, WritingRecord> {
  const records = new Map<string, WritingRecord>();
  const lengths = new Map<string, number>();
  for (const row of rows) {
    const ref = parseWritingItem(row.item);
    if (ref?.kind === "score") records.set(ref.prompt, { score: row.bestScore, at: row.updatedAt, attempts: row.attempts, length: null });
    if (ref?.kind === "length") lengths.set(ref.prompt, row.bestScore);
  }
  for (const [prompt, length] of lengths) {
    const record = records.get(prompt);
    if (record) records.set(prompt, { ...record, length });
  }
  return records;
}

/** 這個題型最近一次練的是哪一題 沒練過是 null */
export function latestOfType(records: ReadonlyMap<string, WritingRecord>, type: WritingTypeId): (WritingRecord & { prompt: string }) | null {
  let latest: (WritingRecord & { prompt: string }) | null = null;
  for (const [prompt, record] of records) {
    if (typeOfPrompt(prompt) !== type) continue;
    if (!latest || record.at > latest.at) latest = { ...record, prompt };
  }
  return latest;
}

/** 沒指定題目時 照順序第一題還沒寫過的 都寫過了就是最久沒寫的那一題 */
export function defaultPrompt(ids: readonly string[], records: ReadonlyMap<string, WritingRecord>): string | null {
  const fresh = ids.find((id) => !records.has(id));
  if (fresh !== undefined) return fresh;
  let oldest: string | null = null;
  for (const id of ids) {
    if (oldest === null || records.get(id)!.at < records.get(oldest)!.at) oldest = id;
  }
  return oldest;
}

/** 網址指定的題目 沒指定或不認得時導到帶著題目的網址 自評後重新整理才不會換成下一題 */
export function practicePrompt(ids: readonly string[], requested: unknown, records: ReadonlyMap<string, WritingRecord>): { id: string; redirect: boolean } | null {
  if (typeof requested === "string" && ids.includes(requested)) return { id: requested, redirect: false };
  const id = defaultPrompt(ids, records);
  return id === null ? null : { id, redirect: true };
}

/** 照順序的下一題 最後一題接回第一題 只有一題時是 null */
export function nextPrompt(ids: readonly string[], current: string): string | null {
  if (ids.length < 2) return null;
  const index = ids.indexOf(current);
  return ids[(index + 1) % ids.length];
}

/** 最近一次模擬寫作 同一次交卷的時間一樣 length 是字數除以 10 */
export type MockRecord = { at: string; parts: { prompt: string; length: number }[] };

export function latestMock(rows: readonly ProgressRow[]): MockRecord | null {
  const mocks = rows.flatMap((row) => {
    const ref = parseWritingItem(row.item);
    return ref?.kind === "mock" ? [{ prompt: ref.prompt, length: row.bestScore, at: row.updatedAt }] : [];
  });
  if (mocks.length === 0) return null;
  const at = mocks.reduce((max, mock) => (mock.at > max ? mock.at : max), mocks[0].at);
  const parts = mocks.filter((mock) => mock.at === at).map(({ prompt, length }) => ({ prompt, length }));
  return { at, parts: parts.sort((a, b) => a.prompt.localeCompare(b.prompt)) };
}

/** 學習首頁的寫作卡片 最近一次自評的那一題 */
export function latestWriting(rows: readonly ProgressRow[]): { prompt: string; score: number; at: string } | null {
  let latest: { prompt: string; score: number; at: string } | null = null;
  for (const [prompt, record] of writingRecords(rows)) {
    if (!latest || record.at > latest.at) latest = { prompt, score: record.score, at: record.at };
  }
  return latest;
}
