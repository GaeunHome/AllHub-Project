import type { TopikItem } from "../../../lib/topik";
import { SPEAKER_PITCH, answerItemId, resumeClock, startClock } from "../../../lib/topik-rules";
import type { PendingProgress } from "../../pending-answers";
import type { ScriptUtterance } from "../../speech";
import type { MockSession } from "../../topik-session";

// 模擬考作答中的變化 畫面與存在這台裝置的那一份共用同一個形狀

type MockPaper = { id: string; title: string; href: string; seed: number | null; minutes: number };

/** 新的一份從頭計時 繼續作答時答案 標記 聽過的題組與題號都留著 時間接著剩下的算 */
export function startSession(paper: MockPaper, questions: string[], from: MockSession | null, now: number): MockSession {
  if (from) return { ...from, clock: resumeClock(from.clock, now) };
  return { paper: paper.id, title: paper.title, href: paper.href, seed: paper.seed, questions, chosen: {}, flags: [], heard: [], current: 0, clock: startClock(paper.minutes * 60_000, now) };
}

/** 這個題組要念的對話稿 兩個人用不同的音高 閱讀 沒有對話稿或已經聽過的不能再念 */
export function scriptToPlay(item: TopikItem, heard: readonly string[]): ScriptUtterance[] | null {
  if (item.section !== "listen" || !item.script || heard.includes(item.setId)) return null;
  return item.script.map((line) => ({ text: line.ko, pitch: SPEAKER_PITCH[line.who] }));
}

/** 開始念就算聽過 */
export const markHeard = (session: MockSession, setId: string): MockSession => ({ ...session, heard: [...session.heard, setId] });

export const chooseAnswer = (session: MockSession, itemId: string, choice: number): MockSession => ({ ...session, chosen: { ...session.chosen, [itemId]: choice } });

export const toggleFlag = (session: MockSession, itemId: string): MockSession => ({ ...session, flags: session.flags.includes(itemId) ? session.flags.filter((id) => id !== itemId) : [...session.flags, itemId] });

/** 交卷時每題一筆 沒答的是 0 同一次交卷的時間一樣 伺服器照卷子與時間分出一份 */
export const mockAnswers = (paper: string, questions: readonly string[], chosen: Readonly<Record<string, number>>, at: Date): PendingProgress[] =>
  questions.map((id) => ({ item: answerItemId(paper, id), score: chosen[id] ?? 0, at: at.toISOString() }));
