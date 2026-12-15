import { useCallback, useEffect, useRef, useState } from "react";
import type { TopikItem } from "../../../lib/topik";
import type { KoreanVoice } from "../../speech";
import { useSayScript } from "../speak-button";
import { scriptToPlay } from "./topik-mock-state";

/** 念兩次之間停一下 */
const PLAY_GAP_MS = 1500;

export type MockPlaying = { setId: string; round: 1 | 2 };

/**
 * 正式考試每題念兩次 念完或被打斷都不能再聽 念不出來的不算聽過
 * 要放在整個模擬考的最外層 開發模式重跑作答畫面的 effect 時才不會打斷剛開始念的
 */
export function useMockAudio(voice: KoreanVoice) {
  const sayScript = useSayScript(voice);
  const [playing, setPlaying] = useState<MockPlaying | null>(null);
  const gapTimer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    window.clearTimeout(gapTimer.current);
    voice.stop();
    setPlaying(null);
  }, [voice]);

  /** 回傳有沒有開始念 有念才記成聽過 */
  const playSet = (item: TopikItem, heard: readonly string[]): boolean => {
    const lines = scriptToPlay(item, heard);
    if (!lines) return false;
    const setId = item.setId;
    const stopped = () => setPlaying((now) => (now?.setId === setId ? null : now));
    const ok = sayScript(lines, 0.9, {
      onEnd: (done) => {
        if (!done) return stopped();
        setPlaying({ setId, round: 2 });
        gapTimer.current = window.setTimeout(() => {
          if (!voice.speakScript(lines, 0.9, { onEnd: stopped })) stopped();
        }, PLAY_GAP_MS);
      },
    });
    if (ok) setPlaying({ setId, round: 1 });
    return ok;
  };

  // 離開這一頁或 Activity 藏起頁面時停下念到一半的對話
  const { stop: stopVoice } = voice;
  useEffect(
    () => () => {
      window.clearTimeout(gapTimer.current);
      stopVoice();
    },
    [stopVoice],
  );

  return { playing, playSet, stop };
}
