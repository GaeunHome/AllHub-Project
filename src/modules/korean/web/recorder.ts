"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { voicedSpan, waveBars } from "./waveform";

// 跟讀的錄音只留在這個分頁的記憶體 不上傳 不存檔 換句 離開頁面或 Activity 藏起頁面時清掉
// 錄完馬上關掉麥克風 iOS 麥克風開著時播放會切到聽筒 音量變小

/** 一句不會念超過這麼久 忘了按停止也會自己停 */
const MAX_MS = 15_000;
const BAR_COUNT = 48;

/** seconds 是整段錄音 voicedSeconds 是去掉頭尾靜音的長度 解碼不了時是 null */
export type Recording = { url: string; seconds: number; voicedSeconds: number | null; bars: number[] | null };

export type RecorderError = "unsupported" | "denied" | "no-device" | "failed";

export type RecorderPhase = "idle" | "starting" | "recording";

function errorOf(error: unknown): RecorderError {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no-device";
  return "failed";
}

/** 解碼後算波形與有聲音的長度 用離線的 AudioContext 不會出聲也不用使用者先點 */
async function analyse(blob: Blob): Promise<Omit<Recording, "url"> | null> {
  if (typeof OfflineAudioContext === "undefined") return null;
  try {
    const buffer = await new OfflineAudioContext(1, 1, 48_000).decodeAudioData(await blob.arrayBuffer());
    const samples = buffer.getChannelData(0);
    const span = voicedSpan(samples, buffer.sampleRate);
    return { seconds: buffer.duration, voicedSeconds: span ? span.end - span.start : null, bars: waveBars(samples, BAR_COUNT) };
  } catch {
    return null;
  }
}

export function useRecorder() {
  const [phase, setPhase] = useState<RecorderPhase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const urlRef = useRef<string | null>(null);
  const discardRef = useRef(false);
  const startedRef = useRef(0);
  // 清掉或離開頁面時加一 等麥克風權限的這段時間換了句子 拿到的麥克風馬上關掉
  const generationRef = useRef(0);

  const releaseMic = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const forget = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else releaseMic();
  }, [releaseMic]);

  /** 換句時清掉 錄到一半的也丟掉 */
  const clear = useCallback(() => {
    generationRef.current++;
    discardRef.current = true;
    stop();
    releaseMic();
    forget();
    setRecording(null);
    setPhase("idle");
  }, [stop, releaseMic, forget]);

  /** 要在使用者按下去時呼叫 onStream 拿到麥克風給語音辨識用 */
  const start = useCallback(
    async (onStream?: (stream: MediaStream) => void): Promise<RecorderError | null> => {
      if (recorderRef.current || streamRef.current) return null;
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return "unsupported";
      setPhase("starting");
      const generation = generationRef.current;
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (error) {
        if (generation === generationRef.current) setPhase("idle");
        return errorOf(error);
      }
      if (generation !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      streamRef.current = stream;
      const chunks: Blob[] = [];
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        releaseMic();
        setPhase("idle");
        return "unsupported";
      }
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        releaseMic();
        setPhase("idle");
        if (discardRef.current || chunks.length === 0) return;
        forget();
        const blob = new Blob(chunks, { type: recorder.mimeType });
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setRecording({ url, seconds: (performance.now() - startedRef.current) / 1000, voicedSeconds: null, bars: null });
        void analyse(blob).then((result) => {
          if (result && urlRef.current === url) setRecording({ url, ...result });
        });
      };
      discardRef.current = false;
      recorderRef.current = recorder;
      recorder.start();
      startedRef.current = performance.now();
      setElapsed(0);
      setPhase("recording");
      onStream?.(stream);
      return null;
    },
    [releaseMic, forget],
  );

  // 錄音中每 0.25 秒看一次 秒數變了才更新 整句的畫面不用跟著重畫 太久自己停
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setInterval(() => {
      const ms = performance.now() - startedRef.current;
      setElapsed(ms - (ms % 1000));
      if (ms >= MAX_MS) stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [phase, stop]);

  // 卸載或 Activity 藏起頁面時 關掉麥克風 清掉錄音 回來時從頭錄
  useLayoutEffect(
    () => () => {
      generationRef.current++;
      discardRef.current = true;
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      setRecording(null);
      setPhase("idle");
    },
    [],
  );

  return { phase, elapsed, recording, start, stop, clear };
}
