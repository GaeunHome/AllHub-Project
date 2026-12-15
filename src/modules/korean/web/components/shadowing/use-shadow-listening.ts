import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { asrPref, startListening, type Listening, type LocalRecognition } from "../../recognition";
import type { RecorderPhase } from "../../recorder";

type Heard = { text: string; error: string | null };

/**
 * 錄音時把同一個麥克風交給裝置上的辨識 錄音停了辨識跟著停 拿結果跟原句比
 * generation 是播放的 換句 重錄或又開始播放後晚到的結果丟掉
 */
export function useShadowListening(recognition: LocalRecognition, phase: RecorderPhase, generation: () => number) {
  const on = asrPref.useValue();
  const [heard, setHeard] = useState<Heard | null>(null);
  const listeningRef = useRef<Listening | null>(null);

  // 換句 卸載或 Activity 藏起頁面時停掉辨識
  useLayoutEffect(
    () => () => {
      listeningRef.current?.abort();
      listeningRef.current = null;
    },
    [],
  );

  // 錄音停了 不管是按停止還是太久自己停 辨識跟著停
  useEffect(() => {
    if (phase !== "idle" || !listeningRef.current) return;
    const listening = listeningRef.current;
    listeningRef.current = null;
    const token = generation();
    void listening.stop().then((result) => {
      if (token === generation()) setHeard(result);
    });
  }, [phase, generation]);

  /** 按下錄音時呼叫 清掉上一次的結果 回傳拿到麥克風後開始辨識的函式 辨識關著或不能用時不做事 */
  const prepare = () => {
    setHeard(null);
    const ctor = on && recognition.status === "available" ? recognition.ctor : null;
    return (stream: MediaStream) => {
      if (ctor) listeningRef.current = startListening(ctor, stream.getAudioTracks()[0] ?? null);
    };
  };

  return { on, heard, prepare };
}
