"use client";

import { useEffect } from "react";
import { useClockStep } from "@/core/ui/live-clock";
import { formatClock, isTimeUp, remainingMs, type ExamClock } from "../../lib/topik-rules";

// TOPIK 的模擬考與模擬寫作共用 倒數與定時存檔各自重畫 作答畫面才不用每秒跟著重畫

/** 每秒算一次剩下的時間 時間到呼叫 onSubmit(true) 第一次算繪還沒有現在時間時用時鐘存的 */
export function useExamCountdown(clock: ExamClock, onSubmit: (timeUp: boolean) => void): number {
  const now = useClockStep(1000);
  useEffect(() => {
    if (now !== null && isTimeUp(clock, now)) onSubmit(true);
  }, [now, clock, onSubmit]);
  return now === null ? clock.leftMs : remainingMs(clock, now);
}

/** 交卷視窗裡的剩下時間 視窗開著時才算繪 */
export function ExamTimeLeft({ clock }: { clock: ExamClock }) {
  const now = useClockStep(1000);
  return formatClock(now === null ? clock.leftMs : remainingMs(clock, now));
}

/** 定時把剩下的時間存起來 不畫東西 */
export function ExamAutosave({ save, everyMs }: { save: () => void; everyMs: number }) {
  const slot = useClockStep(everyMs);
  useEffect(() => {
    if (slot !== null) save();
  }, [slot, save]);
  return null;
}
