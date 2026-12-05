"use client";

import { useCallback, useEffect, useState } from "react";

// 朗讀用瀏覽器內建的 speechSynthesis 不連任何服務
// 優先挑在裝置上念的語音 Chrome 的 Google 語音是雲端的 句子會送到 Google

export type VoiceLike = Pick<SpeechSynthesisVoice, "lang" | "localService" | "name">;

/** Chrome Android 的語言可能寫成 ko_KR */
const isKorean = (voice: VoiceLike) => voice.lang.replace("_", "-").toLowerCase().startsWith("ko");

export function pickKoreanVoice<T extends VoiceLike>(voices: readonly T[]): T | null {
  const korean = voices.filter(isKorean);
  return korean.find((voice) => voice.localService) ?? korean[0] ?? null;
}

/** getVoices 一開始可能是空的 等 voiceschanged 再多等一下 還沒有才算沒有 */
const WAIT_MS = 1500;

/** 聽音選字與跟讀的語速 慢速是給聽不清楚時用的 平常的語速跟字卡一樣 */
export const SPEECH_RATES = [
  { id: "slow", label: "0.75 倍", rate: 0.7 },
  { id: "normal", label: "1 倍", rate: 0.9 },
] as const;
export type SpeechRateId = (typeof SPEECH_RATES)[number]["id"];

/** 開始與念完 跟讀用來量示範多長 念完再接著放錄音 finished 是 false 時是被打斷或念不出來 */
export type SpeakEvents = { onStart?: () => void; onEnd?: (finished: boolean) => void };

/** TOPIK 的對話稿一句一段 兩個人用同一個韓文語音 用音高分開 */
export type ScriptUtterance = { text: string; pitch: number };

/** rate 是語速 平常 0.9 慢速練習用 0.75 倍 speakScript 照順序念完整段 stop 停下正在念的 */
export type KoreanVoice = {
  status: "loading" | "ready" | "missing";
  speak: (text: string, rate?: number, events?: SpeakEvents) => boolean;
  speakScript: (lines: readonly ScriptUtterance[], rate?: number, events?: SpeakEvents) => boolean;
  stop: () => void;
};

export function useKoreanVoice(): KoreanVoice {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
    if (!synth) {
      const timer = window.setTimeout(() => setWaited(true), 0);
      return () => window.clearTimeout(timer);
    }
    const update = () => setVoice(pickKoreanVoice(synth.getVoices()));
    update();
    synth.addEventListener("voiceschanged", update);
    const timer = window.setTimeout(() => setWaited(true), WAIT_MS);
    return () => {
      synth.removeEventListener("voiceschanged", update);
      window.clearTimeout(timer);
      synth.cancel();
    };
  }, []);

  const speak = useCallback(
    (text: string, rate = 0.9, events: SpeakEvents = {}) => {
      const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
      if (!synth || !voice) return false;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang.replace("_", "-");
      utterance.rate = rate;
      const { onStart, onEnd } = events;
      if (onStart) utterance.onstart = onStart;
      // 被下一次 cancel 打斷時是 error 也要通知 等著接下一段的才不會卡住
      if (onEnd) {
        utterance.onend = () => onEnd(true);
        utterance.onerror = () => onEnd(false);
      }
      synth.speak(utterance);
      return true;
    },
    [voice],
  );

  const speakScript = useCallback(
    (lines: readonly ScriptUtterance[], rate = 0.9, { onStart, onEnd }: SpeakEvents = {}) => {
      const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
      if (!synth || !voice || lines.length === 0) return false;
      synth.cancel();
      let ended = false;
      const finish = (finished: boolean) => {
        if (ended) return;
        ended = true;
        onEnd?.(finished);
      };
      lines.forEach((line, i) => {
        const utterance = new SpeechSynthesisUtterance(line.text);
        utterance.voice = voice;
        utterance.lang = voice.lang.replace("_", "-");
        utterance.rate = rate;
        utterance.pitch = line.pitch;
        if (i === 0 && onStart) utterance.onstart = onStart;
        utterance.onerror = () => finish(false);
        if (i === lines.length - 1) utterance.onend = () => finish(true);
        synth.speak(utterance);
      });
      return true;
    },
    [voice],
  );

  const stop = useCallback(() => {
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  return { status: voice ? "ready" : waited ? "missing" : "loading", speak, speakScript, stop };
}
