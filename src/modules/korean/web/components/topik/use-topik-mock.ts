import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useToast } from "@/core/ui/toast";
import type { TopikItem } from "../../../lib/topik";
import { addPendingProgress, flushPending } from "../../pending-answers";
import type { KoreanVoice } from "../../speech";
import { clearMockSession, type MockSession } from "../../topik-session";
import { chooseAnswer, markHeard, mockAnswers, startSession, toggleFlag } from "./topik-mock-state";
import { useMockAudio } from "./use-mock-audio";

type MockPaper = { id: string; title: string; minutes: number; seed: number | null; href: string; items: TopikItem[] };

type Finished = { chosen: Record<string, number>; at: Date; saving: "saving" | "failed" };

const resultHref = (paper: string) => `/korean/topik/result/${paper}`;

/** 一份模擬考從開始 作答到交卷 交卷後先存在這台裝置再送出 送成功換到成績頁 */
export function useTopikMock(userId: string, paper: MockPaper, voice: KoreanVoice) {
  const router = useRouter();
  const toast = useToast();
  const audio = useMockAudio(voice);
  const questionIds = useMemo(() => paper.items.map((item) => item.id), [paper.items]);
  const [session, setSession] = useState<MockSession | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const submittedRef = useRef(false);

  const begin = (from: MockSession | null) => {
    const next = startSession(paper, questionIds, from, Date.now());
    submittedRef.current = false;
    const item = paper.items[next.current];
    // 按開始是使用者的動作 瀏覽器才讓它出聲
    setSession(item && audio.playSet(item, next.heard) ? markHeard(next, item.setId) : next);
  };

  /** 換到別的題組就停 沒聽過的題組一換過去就開始念 */
  const goTo = (index: number) => {
    const to = paper.items[index];
    if (!session || !to) return;
    const from = paper.items[session.current];
    const sameSet = from?.setId === to.setId;
    if (!sameSet) audio.stop();
    const moved = { ...session, current: index };
    setSession(!sameSet && audio.playSet(to, session.heard) ? markHeard(moved, to.setId) : moved);
  };

  const play = () => {
    const item = session && paper.items[session.current];
    if (session && item && audio.playSet(item, session.heard)) setSession(markHeard(session, item.setId));
  };

  const choose = (itemId: string, choice: number) => setSession((current) => current && chooseAnswer(current, itemId, choice));
  const flag = (itemId: string) => setSession((current) => current && toggleFlag(current, itemId));

  const finish = async (timeUp: boolean) => {
    if (!session || submittedRef.current) return;
    submittedRef.current = true;
    audio.stop();
    const at = new Date();
    const { chosen } = session;
    addPendingProgress(userId, ...mockAnswers(paper.id, questionIds, chosen, at));
    clearMockSession(userId);
    setSession(null);
    setFinished({ chosen, at, saving: "saving" });
    if (timeUp) toast.warning("時間到了", "已經自動交卷");
    const outcome = await flushPending(userId);
    if (outcome.ok) router.replace(resultHref(paper.id));
    else setFinished((now) => now && { ...now, saving: "failed" });
  };

  return {
    questionIds,
    session,
    setSession,
    finished,
    playing: audio.playing,
    submittedRef,
    begin,
    goTo,
    play,
    choose,
    toggleFlag: flag,
    submit: (timeUp: boolean) => void finish(timeUp),
  };
}

export type TopikMockControls = ReturnType<typeof useTopikMock>;
