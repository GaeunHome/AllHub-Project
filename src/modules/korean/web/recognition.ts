"use client";

import { useCallback, useEffect, useState } from "react";
import { createLocalPref, onOff } from "@/core/ui/local-pref";

// 語音辨識只在瀏覽器保證在裝置上辨識時提供 不退回雲端 看有沒有這幾個 API 不看瀏覽器的名字
// 規範裡 processLocally 是 true 時 裝置上不能辨識就直接失敗 不會改送到雲端

const LANG = "ko-KR";
const LOCAL = { langs: [LANG], processLocally: true };

export type LocalAvailability = "available" | "downloadable" | "downloading" | "unavailable";

type Alternative = { transcript: string };
type RecognitionResult = ArrayLike<Alternative> & { isFinal: boolean };

export type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
};

export type RecognitionCtor = {
  new (): RecognitionLike;
  available(options: typeof LOCAL): Promise<string>;
  install(options: typeof LOCAL): Promise<boolean>;
};

/** available install 與 processLocally 三個都有才算 少一個的瀏覽器保證不了在裝置上辨識 這個功能就不出現 */
export function localRecognition(scope: object): RecognitionCtor | null {
  const { SpeechRecognition, webkitSpeechRecognition } = scope as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const found = SpeechRecognition ?? webkitSpeechRecognition;
  if (typeof found !== "function") return null;
  const ctor = found as { available?: unknown; install?: unknown; prototype?: object };
  if (typeof ctor.available !== "function" || typeof ctor.install !== "function") return null;
  if (!ctor.prototype || !("processLocally" in ctor.prototype)) return null;
  return found as unknown as RecognitionCtor;
}

/** 這台裝置能不能在裝置上辨識韓文 問不到就當作不能 */
export async function localAvailability(ctor: RecognitionCtor): Promise<LocalAvailability> {
  try {
    const status = await ctor.available(LOCAL);
    return status === "available" || status === "downloadable" || status === "downloading" ? status : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** 辨識到一半 stop 後等它把最後的結果交回來 error 是辨識失敗的原因 */
export type Listening = { stop: () => Promise<{ text: string; error: string | null }>; abort: () => void };

/**
 * 開始辨識 一定設 processLocally 設不上去就不辨識
 * 有錄音的麥克風就交給它 不支援傳入的瀏覽器照規範會忽略 自己開麥克風
 */
export function startListening(ctor: RecognitionCtor, track: MediaStreamTrack | null): Listening | null {
  const recognition = new ctor();
  recognition.lang = LANG;
  recognition.processLocally = true;
  if (recognition.processLocally !== true) return null;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  let text = "";
  let error: string | null = null;
  recognition.onresult = (event) => {
    text = Array.from(event.results)
      .filter((result) => result.isFinal)
      .map((result) => result[0]?.transcript ?? "")
      .join(" ");
  };
  recognition.onerror = (event) => {
    error = event.error;
  };
  const ended = new Promise<{ text: string; error: string | null }>((resolve) => {
    recognition.onend = () => resolve({ text: text.trim(), error });
  });
  try {
    if (track) recognition.start(track);
    else recognition.start();
  } catch {
    return null;
  }
  return {
    stop: () => {
      recognition.stop();
      return ended;
    },
    abort: () => recognition.abort(),
  };
}

/** 這台裝置自己的偏好 預設關 */
export const asrPref = createLocalPref<boolean>({ key: "allhub:korean:asr", defaultValue: false, ...onOff });

export type LocalRecognition = {
  /** none 是瀏覽器沒有裝置上的辨識 checking 是還在問 */
  status: LocalAvailability | "none" | "checking";
  ctor: RecognitionCtor | null;
  /** 第一次用要下載語言包 要在使用者按下去時呼叫 */
  install: () => Promise<boolean>;
};

export function useLocalRecognition(): LocalRecognition {
  const [ctor, setCtor] = useState<RecognitionCtor | null>(null);
  const [status, setStatus] = useState<LocalRecognition["status"]>("checking");

  useEffect(() => {
    let alive = true;
    const found = localRecognition(window);
    void (found ? localAvailability(found) : Promise.resolve("none" as const)).then((next) => {
      if (!alive) return;
      setCtor(() => found);
      setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  const install = useCallback(async () => {
    if (!ctor) return false;
    setStatus("downloading");
    try {
      const done = await ctor.install(LOCAL);
      setStatus(done ? "available" : await localAvailability(ctor));
      return done;
    } catch {
      setStatus(await localAvailability(ctor));
      return false;
    }
  }, [ctor]);

  return { status, ctor, install };
}
