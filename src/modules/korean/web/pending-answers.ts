"use client";

import { useSyncExternalStore } from "react";
import { SYNC_MAX_ANSWERS } from "../lib/rules";
import type { Rating } from "../lib/srs";

// 作答先存在這台裝置 整批送出 送不出去就留著 下次打開時再送
// key 帶使用者 id 同一台電腦換人登入時不會送到別人的帳號

export type PendingAnswer = { card: string; rating: Rating; at: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const SYNC_API = "/api/korean/sync";

export const pendingKey = (userId: string) => `allhub:korean:pending:${userId}`;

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

export function readPending(userId: string, store = storeOf()): PendingAnswer[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(pendingKey(userId)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isAnswer) : [];
  } catch {
    return [];
  }
}

function writePending(userId: string, answers: PendingAnswer[], store = storeOf()): void {
  try {
    if (answers.length === 0) store?.removeItem(pendingKey(userId));
    else store?.setItem(pendingKey(userId), JSON.stringify(answers));
  } catch {
    // 瀏覽器不給存 這一題只留在記憶體 結束時照樣送出
  }
  window.dispatchEvent(new Event(PENDING_EVENT));
}

export function addPending(userId: string, answer: PendingAnswer): number {
  const answers = [...readPending(userId), answer];
  writePending(userId, answers);
  return answers.length;
}

const sameAnswer = (a: PendingAnswer, b: PendingAnswer) => a.card === b.card && a.at === b.at && a.rating === b.rating;

export type SyncOutcome = { ok: true; saved: number } | { ok: false };

/**
 * 送出這台裝置上還沒存檔的作答 成功才從裝置上拿掉送出去的那幾題
 * 頁面藏起來時用 keepalive 關掉分頁也送得出去
 */
export async function flushPending(userId: string, { keepalive = false }: { keepalive?: boolean } = {}): Promise<SyncOutcome> {
  const batch = readPending(userId).slice(0, SYNC_MAX_ANSWERS);
  if (batch.length === 0) return { ok: true, saved: 0 };
  try {
    const response = await fetch(SYNC_API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers: batch }), keepalive });
    if (!response.ok) return { ok: false };
    const result = (await response.json()) as { saved: number };
    // 送出的這段時間可能又多答了幾題 只拿掉送出去的
    writePending(
      userId,
      readPending(userId).filter((answer) => !batch.some((sent) => sameAnswer(sent, answer))),
    );
    return { ok: true, saved: result.saved };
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
