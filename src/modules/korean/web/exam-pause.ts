import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { pauseClock, type ExamClock } from "../lib/topik-rules";

// 模擬考作答中離開這一頁 換頁 關分頁或 Activity 藏起來時暫停計時 回來時把離開的時間補回時鐘
// TOPIK 的模擬考與模擬寫作共用 補回之前時鐘還是舊的 這段時間 paused 是 true 不判斷時間到也不存檔

type Clocked = { clock: ExamClock };

/** persist 存這一份 時鐘要存成暫停的 回傳的 isPaused 給判斷時間到與定時存檔用 */
export function useExamPause<T extends Clocked>(setSession: (update: (session: T | null) => T | null) => void, persist: () => void): () => boolean {
  const hiddenAt = useRef<number | null>(null);
  const paused = useRef(false);

  useEffect(() => {
    const hidden = hiddenAt.current;
    const resume =
      hidden === null
        ? undefined
        : window.setTimeout(() => {
            const gap = Date.now() - hidden;
            // 回來的那一次重畫已經拿到新的時間 要先換好時鐘才能再判斷時間到
            flushSync(() => setSession((current) => (current && current.clock.since !== null ? { ...current, clock: { ...current.clock, since: current.clock.since + gap } } : current)));
            hiddenAt.current = null;
            paused.current = false;
          }, 0);
    const pause = () => {
      if (!paused.current) persist();
    };
    window.addEventListener("pagehide", pause);
    return () => {
      window.clearTimeout(resume);
      window.removeEventListener("pagehide", pause);
      pause();
      // 開發模式回來時會再收一次再掛一次 不能把第一次離開的時間蓋掉
      if (hiddenAt.current === null) hiddenAt.current = Date.now();
      paused.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在掛上與藏起來時跑，作答的變化由各自的存檔處理
  }, []);

  return useCallback(() => paused.current, []);
}

type AutosaveOptions<T> = {
  userId: string;
  /** 存進這台裝置 傳模組層的函式 每次重畫都換一個會讓每次重畫都存一次 */
  write: (userId: string, session: T) => void;
  /** 交卷後卸載的那一次不再存 */
  submittedRef: { current: boolean };
  onSubmit: (timeUp: boolean) => void;
};

/**
 * 作答中的存檔與時間到 作答一改就存 時鐘存成暫停的 離開這一頁時暫停計時
 * 回傳的 save 給定時存檔 timeUp 給倒數 補回離開的時間之前兩個都不做
 */
export function useExamAutosave<T extends Clocked>(session: T, setSession: (update: (session: T | null) => T | null) => void, { userId, write, submittedRef, onSubmit }: AutosaveOptions<T>) {
  const latest = useRef(session);
  const persist = useCallback(() => {
    if (!submittedRef.current) write(userId, { ...latest.current, clock: pauseClock(latest.current.clock, Date.now()) });
  }, [userId, submittedRef, write]);
  const isPaused = useExamPause(setSession, persist);
  const save = useCallback(() => {
    if (!isPaused()) persist();
  }, [isPaused, persist]);
  const timeUp = useCallback(
    (byTime: boolean) => {
      if (!isPaused()) onSubmit(byTime);
    },
    [isPaused, onSubmit],
  );
  useEffect(() => {
    latest.current = session;
    save();
  }, [session, save]);
  return { save, timeUp };
}
