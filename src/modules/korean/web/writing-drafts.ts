import type { ExamClock } from "../lib/topik-rules";
import type { BlankMark } from "../lib/writing-rules";

// 寫的文章只存在這台裝置 站長的決定 帳號只存自評與字數 交卷後草稿清掉
// key 帶使用者 id 同一台電腦換人登入時看不到別人寫的

/** 51 52 是兩個空格 53 54 是一篇文章 savedAt 是最後一次改的時間 */
export type WritingDraft = { kind: "blanks"; blanks: Record<BlankMark, string>; savedAt: number } | { kind: "text"; text: string; savedAt: number };

/** 模擬寫作 seed 是網址上的種子 clock 存的時候一律是暫停的 */
export type WritingMockSession = { seed: number; chart: string; essay: string; texts: { chart: string; essay: string }; clock: ExamClock };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const draftsKey = (userId: string) => `allhub:korean:writing:${userId}`;
export const writingMockKey = (userId: string) => `allhub:korean:writing-mock:${userId}`;

const storeOf = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const isText = (value: unknown): value is string => typeof value === "string";

function isDraft(value: unknown): value is WritingDraft {
  const v = value as WritingDraft;
  if (typeof v?.savedAt !== "number") return false;
  if (v.kind === "text") return isText(v.text);
  return v.kind === "blanks" && typeof v.blanks === "object" && v.blanks !== null && isText(v.blanks["㉠"]) && isText(v.blanks["㉡"]);
}

/** 存著的原文 畫面用它當外部的值 內容沒變時是同一個字串 */
export function rawDrafts(userId: string, store = storeOf()): string | null {
  try {
    return store?.getItem(draftsKey(userId)) ?? null;
  } catch {
    return null;
  }
}

export function parseDrafts(raw: string | null): Record<string, WritingDraft> {
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, WritingDraft] => isDraft(entry[1])));
  } catch {
    return {};
  }
}

function writeDrafts(userId: string, drafts: Record<string, WritingDraft>, store: Store | null): void {
  try {
    if (Object.keys(drafts).length === 0) store?.removeItem(draftsKey(userId));
    else store?.setItem(draftsKey(userId), JSON.stringify(drafts));
  } catch {
    // 瀏覽器不給存 寫的字只留在這一頁
  }
}

/** 空的草稿不留 */
const isEmpty = (draft: WritingDraft) => (draft.kind === "text" ? draft.text.trim() === "" : draft.blanks["㉠"].trim() === "" && draft.blanks["㉡"].trim() === "");

const othersThan = (userId: string, prompt: string, store: Store | null) => Object.fromEntries(Object.entries(parseDrafts(rawDrafts(userId, store))).filter(([id]) => id !== prompt));

export function saveDraft(userId: string, prompt: string, draft: WritingDraft, store = storeOf()): void {
  const rest = othersThan(userId, prompt, store);
  writeDrafts(userId, isEmpty(draft) ? rest : { ...rest, [prompt]: draft }, store);
}

export function clearDraft(userId: string, prompt: string, store = storeOf()): void {
  writeDrafts(userId, othersThan(userId, prompt, store), store);
}

/** 首頁的沒寫完的 是最後改的那一題 */
export function latestDraft(drafts: Record<string, WritingDraft>): { prompt: string; draft: WritingDraft } | null {
  let latest: { prompt: string; draft: WritingDraft } | null = null;
  for (const [prompt, draft] of Object.entries(drafts)) {
    if (!latest || draft.savedAt > latest.draft.savedAt) latest = { prompt, draft };
  }
  return latest;
}

function isMock(value: unknown): value is WritingMockSession {
  const v = value as WritingMockSession;
  return Number.isInteger(v?.seed) && isText(v.chart) && isText(v.essay) && isText(v.texts?.chart) && isText(v.texts.essay) && typeof v.clock?.leftMs === "number" && (v.clock.since === null || typeof v.clock.since === "number");
}

/** 繼續寫的網址帶著題目 題庫增減後也接得回同一份 */
export const writingMockHref = (session: Pick<WritingMockSession, "seed" | "chart" | "essay">) => `/korean/writing/mock?seed=${session.seed}&chart=${session.chart}&essay=${session.essay}`;

export function rawWritingMock(userId: string, store = storeOf()): string | null {
  try {
    return store?.getItem(writingMockKey(userId)) ?? null;
  } catch {
    return null;
  }
}

export function parseWritingMock(raw: string | null): WritingMockSession | null {
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    return isMock(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeWritingMock(userId: string, session: WritingMockSession, store = storeOf()): void {
  try {
    store?.setItem(writingMockKey(userId), JSON.stringify(session));
  } catch {
    // 瀏覽器不給存 離開這一頁就不能繼續
  }
}

export function clearWritingMock(userId: string, store = storeOf()): void {
  try {
    store?.removeItem(writingMockKey(userId));
  } catch {
    // 清不掉也沒關係 下次開始新的一份時會蓋過去
  }
}
