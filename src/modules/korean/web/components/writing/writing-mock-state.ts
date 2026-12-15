import { remainingMs, resumeClock, startClock, type ExamClock } from "../../../lib/topik-rules";
import { MOCK_WRITING_MINUTES, countCells, lengthItemScore, mockItemId, writingLengthItemId } from "../../../lib/writing-rules";
import type { PendingProgress } from "../../pending-answers";
import type { WritingMockSession } from "../../writing-drafts";

type Pair = { seed: number; chart: string; essay: string };

/** 新的一份從頭計時 繼續寫時寫的字留著 時間接著剩下的算 */
export function startWritingMock(pair: Pair, from: WritingMockSession | null, now: number): WritingMockSession {
  if (from) return { ...from, clock: resumeClock(from.clock, now) };
  return { ...pair, texts: { chart: "", essay: "" }, clock: startClock(MOCK_WRITING_MINUTES * 60_000, now) };
}

/** 交卷時用了多久 離開這一頁暫停的時間不算 */
export const usedMs = (clock: ExamClock, now: number) => MOCK_WRITING_MINUTES * 60_000 - remainingMs(clock, now);

/** 交卷時兩題各存模擬寫作與題型練習的字數 同一次交卷時間一樣 */
export function writingMockProgress(prompts: { chart: string; essay: string }, texts: WritingMockSession["texts"], at: Date): PendingProgress[] {
  const parts = [
    { prompt: prompts.chart, cells: countCells(texts.chart) },
    { prompt: prompts.essay, cells: countCells(texts.essay) },
  ];
  return parts.flatMap(({ prompt, cells }) => [
    { item: mockItemId(prompt), score: lengthItemScore(cells), at: at.toISOString() },
    { item: writingLengthItemId(prompt), score: lengthItemScore(cells), at: at.toISOString() },
  ]);
}
