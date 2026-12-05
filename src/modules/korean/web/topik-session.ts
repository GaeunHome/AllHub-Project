import type { ExamClock } from "../lib/topik-rules";

// 還沒交卷的模擬考存在這台裝置 離開頁面後回來可以繼續 交卷或重新開始時清掉
// key 帶使用者 id 同一台電腦換人登入時看不到別人的作答 一個人同時只留一份

/**
 * questions 是這一份的題目順序 迷你模擬考的 seed 是網址上的種子 heard 是聽過的題組
 * chosen 是每題選了第幾個 clock 存的時候一律是暫停的
 */
export type MockSession = {
  paper: string;
  title: string;
  href: string;
  seed: number | null;
  questions: string[];
  chosen: Record<string, number>;
  flags: string[];
  heard: string[];
  current: number;
  clock: ExamClock;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const mockSessionKey = (userId: string) => `allhub:korean:topik-mock:${userId}`;

const storeOf = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

function isSession(value: unknown): value is MockSession {
  const v = value as MockSession;
  return (
    typeof v?.paper === "string" &&
    typeof v.title === "string" &&
    typeof v.href === "string" &&
    v.href.startsWith("/korean/topik/mock/") &&
    (v.seed === null || Number.isInteger(v.seed)) &&
    strings(v.questions) &&
    strings(v.flags) &&
    strings(v.heard) &&
    Number.isInteger(v.current) &&
    typeof v.chosen === "object" &&
    v.chosen !== null &&
    Object.values(v.chosen).every((choice) => Number.isInteger(choice) && choice >= 1 && choice <= 4) &&
    typeof v.clock?.leftMs === "number" &&
    (v.clock.since === null || typeof v.clock.since === "number")
  );
}

/** 存著的原文 畫面用它當外部的值 內容沒變時是同一個字串 */
export function rawMockSession(userId: string, store = storeOf()): string | null {
  try {
    return store?.getItem(mockSessionKey(userId)) ?? null;
  } catch {
    return null;
  }
}

export function parseMockSession(raw: string | null): MockSession | null {
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export const readMockSession = (userId: string, store = storeOf()): MockSession | null => parseMockSession(rawMockSession(userId, store));

export function writeMockSession(userId: string, session: MockSession, store = storeOf()): void {
  try {
    store?.setItem(mockSessionKey(userId), JSON.stringify(session));
  } catch {
    // 瀏覽器不給存 這次的作答只留在分頁裡 交卷照樣送出
  }
}

export function clearMockSession(userId: string, store = storeOf()): void {
  try {
    store?.removeItem(mockSessionKey(userId));
  } catch {
    // 清不掉也沒關係 下次開始時會蓋過去
  }
}

/** 同一份卷子 同一組題目才接著考 題庫更新後抽到的題目不一樣就重新開始 */
export const sameExam = (session: MockSession, paper: string, questions: readonly string[]) => session.paper === paper && session.questions.length === questions.length && session.questions.every((id, i) => id === questions[i]);
