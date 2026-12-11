import { randomInt } from "node:crypto";
import content from "./content/writing.json";
import { WRITING_PROMPT_ID, parseWritingItem, type ChartPrompt, type EssayPrompt, type WritingContent, type WritingPrompt, type WritingTypeId } from "./writing-rules";

// 寫作的題目與範文只在伺服器讀 頁面把要寫的那一題交給畫面 client 元件不能 import 這個檔

/** 照題號與 id 排 */
export const WRITING_PROMPTS: readonly WritingPrompt[] = (content as WritingContent).prompts;

const BY_ID = new Map(WRITING_PROMPTS.map((prompt) => [prompt.id, prompt]));

export const findWritingPrompt = (id: string | undefined): WritingPrompt | undefined => (id && WRITING_PROMPT_ID.test(id) ? BY_ID.get(id) : undefined);

export const promptsOfType = (type: WritingTypeId): WritingPrompt[] => WRITING_PROMPTS.filter((prompt) => prompt.type === type);

/** 進度只收現在有的題目 字數與模擬寫作只有 53 54 題 */
export function isKnownWritingItem(item: string): boolean {
  const ref = parseWritingItem(item);
  const prompt = ref && BY_ID.get(ref.prompt);
  if (!ref || !prompt) return false;
  return ref.kind === "score" || prompt.type === 53 || prompt.type === 54;
}

/** 模擬寫作的種子放在網址上 重新整理或回來繼續是同一份 */
const MOCK_SEED_MAX = 2_000_000_000;
// 種子只決定出哪兩題 不是秘密 用 crypto 的亂數是為了不讓 CodeQL 當成不安全的亂數
export const newMockSeed = () => randomInt(1, MOCK_SEED_MAX + 1);
export const parseMockSeed = (value: unknown): number | null => {
  const seed = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(seed) && seed >= 1 && seed <= MOCK_SEED_MAX ? seed : null;
};

/** 種子決定 53 與 54 各哪一題 種子連續時每一種組合輪一次 */
export function mockPair(seed: number): { chart: ChartPrompt; essay: EssayPrompt } | null {
  const charts = WRITING_PROMPTS.filter((prompt): prompt is ChartPrompt => prompt.type === 53);
  const essays = WRITING_PROMPTS.filter((prompt): prompt is EssayPrompt => prompt.type === 54);
  if (charts.length === 0 || essays.length === 0) return null;
  const n = seed - 1;
  return { chart: charts[n % charts.length], essay: essays[Math.floor(n / charts.length) % essays.length] };
}

/** 網址帶了 53 與 54 的題目時照網址 題庫增減後沒交卷的那一份還接得回來 不然照種子挑 */
export function mockPairFor(seed: number, ids: { chart?: unknown; essay?: unknown }): { chart: ChartPrompt; essay: EssayPrompt } | null {
  const chart = typeof ids.chart === "string" ? findWritingPrompt(ids.chart) : undefined;
  const essay = typeof ids.essay === "string" ? findWritingPrompt(ids.essay) : undefined;
  if (chart?.type === 53 && essay?.type === 54) return { chart, essay };
  return mockPair(seed);
}

/** 這些題目都有盲審紀錄 標題旁的 i 圓圈才寫盲審 */
export const reviewedAllPrompts = (prompts: readonly WritingPrompt[]): boolean => prompts.length > 0 && prompts.every((prompt) => (prompt.review?.length ?? 0) > 0);

export const writingNote = (reviewed: boolean) => `題目與範文由 AI 撰寫${reviewed ? " 經另一個 AI 盲審" : ""} 不是考古題 有錯請回報站長`;
