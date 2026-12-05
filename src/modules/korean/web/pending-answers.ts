"use client";

import { useSyncExternalStore } from "react";
import { SYNC_MAX_ANSWERS, SYNC_MAX_PROGRESS } from "../lib/rules";
import type { Rating } from "../lib/srs";
import { parseTopikItem } from "../lib/topik-rules";

// 作答與課的分數先存在這台裝置 整批送出 送不出去就留著 下次打開時再送
// key 帶使用者 id 同一台電腦換人登入時不會送到別人的帳號

export type PendingAnswer = { card: string; rating: Rating; at: string };
export type PendingProgress = { item: string; score: number; at: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const SYNC_API = "/api/korean/sync";

export const pendingKey = (userId: string) => `allhub:korean:pending:${userId}`;
export const pendingProgressKey = (userId: string) => `allhub:korean:pending-progress:${userId}`;

/** 同一個分頁裡改了待存檔的題數 畫面的小標籤跟著更新 */
export const PENDING_EVENT = "korean-pending";

const storeOf = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

function isAnswer(value: unknown): value is PendingAnswer {
  const v = value as PendingAnswer;
  return typeof v?.card === "string" && typeof v.at === "string" && [1, 2, 3, 4].includes(v.rating);
}

function isProgress(value: unknown): value is PendingProgress {
  const v = value as PendingProgress;
  return typeof v?.item === "string" && typeof v.at === "string" && Number.isInteger(v.score) && v.score >= 0 && v.score <= 100;
}

function readList<T>(key: string, valid: (value: unknown) => value is T, store: Store | null): T[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(valid) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, items: unknown[], store: Store | null): void {
  try {
    if (items.length === 0) store?.removeItem(key);
    else store?.setItem(key, JSON.stringify(items));
  } catch {
    // 瀏覽器不給存 這一筆只留在記憶體 結束時照樣送出
  }
  window.dispatchEvent(new Event(PENDING_EVENT));
}

export const readPending = (userId: string, store = storeOf()): PendingAnswer[] => readList(pendingKey(userId), isAnswer, store);
export const readPendingProgress = (userId: string, store = storeOf()): PendingProgress[] => readList(pendingProgressKey(userId), isProgress, store);

/** 作答或課的分數還有沒存檔的 */
export const hasPending = (userId: string) => readPending(userId).length > 0 || readPendingProgress(userId).length > 0;

export function addPending(userId: string, answer: PendingAnswer): number {
  const answers = [...readPending(userId), answer];
  writeList(pendingKey(userId), answers, storeOf());
  return answers.length;
}

export function addPendingProgress(userId: string, ...entries: PendingProgress[]): void {
  writeList(pendingProgressKey(userId), [...readPendingProgress(userId), ...entries], storeOf());
}

/** 一次模擬考的每題要同一次送出 伺服器才算得出整份的分數 照順序取 不把一份拆成兩次 */
export function progressBatch(entries: readonly PendingProgress[], max = SYNC_MAX_PROGRESS): PendingProgress[] {
  const groups: PendingProgress[][] = [];
  for (const entry of entries) {
    const ref = parseTopikItem(entry.item);
    const last = groups.at(-1);
    const sameMock = ref?.kind === "answer" && last !== undefined && last[0].at === entry.at && last[0].item.startsWith(`topik:${ref.paper}:`);
    if (sameMock) last.push(entry);
    else groups.push([entry]);
  }
  const batch: PendingProgress[] = [];
  for (const group of groups) {
    if (batch.length + group.length > max) break;
    batch.push(...group);
  }
  // 一份比上限還大時伺服器反正不收 照樣送出 才不會一直卡在這台裝置
  return batch.length === 0 ? (groups[0] ?? []).slice(0, max) : batch;
}

const sameAnswer = (a: PendingAnswer, b: PendingAnswer) => a.card === b.card && a.at === b.at && a.rating === b.rating;
const sameProgress = (a: PendingProgress, b: PendingProgress) => a.item === b.item && a.at === b.at && a.score === b.score;

export type SyncOutcome = { ok: true; saved: number } | { ok: false };

/**
 * 送出這台裝置上還沒存檔的作答與課的分數 成功才從裝置上拿掉送出去的那幾筆
 * 頁面藏起來時用 keepalive 關掉分頁也送得出去
 */
export async function flushPending(userId: string, { keepalive = false }: { keepalive?: boolean } = {}): Promise<SyncOutcome> {
  const answers = readPending(userId).slice(0, SYNC_MAX_ANSWERS);
  const progress = progressBatch(readPendingProgress(userId));
  if (answers.length === 0 && progress.length === 0) return { ok: true, saved: 0 };
  try {
    const response = await fetch(SYNC_API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers, progress }), keepalive });
    if (!response.ok) return { ok: false };
    const result = (await response.json()) as { saved: number; progress?: { saved: number } };
    // 送出的這段時間可能又多答了幾題 只拿掉送出去的
    const store = storeOf();
    writeList(
      pendingKey(userId),
      readPending(userId).filter((answer) => !answers.some((sent) => sameAnswer(sent, answer))),
      store,
    );
    writeList(
      pendingProgressKey(userId),
      readPendingProgress(userId).filter((entry) => !progress.some((sent) => sameProgress(sent, entry))),
      store,
    );
    return { ok: true, saved: result.saved + (result.progress?.saved ?? 0) };
  } catch {
    return { ok: false };
  }
}

function subscribePending(onChange: () => void): () => void {
  window.addEventListener(PENDING_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(PENDING_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** 這台裝置上還沒存檔的題數 別的分頁改了也跟著變 伺服器算繪時是 0 */
export function usePendingCount(userId: string): number {
  return useSyncExternalStore(subscribePending, () => readPending(userId).length, () => 0);
}
