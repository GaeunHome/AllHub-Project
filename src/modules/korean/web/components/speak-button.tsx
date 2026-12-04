"use client";

import { useCallback } from "react";
import { Icon } from "@/core/ui/icon";
import { useToast } from "@/core/ui/toast";
import type { KoreanVoice } from "../speech";

/** 念出來 沒有韓文語音時跳提示說怎麼加 */
export function useSay(voice: KoreanVoice): (text: string, rate?: number) => void {
  const toast = useToast();
  return useCallback(
    (text: string, rate?: number) => {
      if (voice.speak(text, rate)) return;
      if (voice.status === "missing") toast.warning("這台裝置沒有韓文語音", "到系統設定的語言與語音加入韓文 再重新整理");
      else toast.warning("語音還在準備", "請過一秒再按一次");
    },
    [voice, toast],
  );
}

export function SpeakButton({ text, voice, label = "念出來" }: { text: string; voice: KoreanVoice; label?: string }) {
  const say = useSay(voice);
  return (
    <button
      type="button"
      aria-label={label}
      className="btn-secondary btn-icon shrink-0"
      onClick={(event) => {
        // 卡片本身點了會翻面 念的時候不要翻
        event.stopPropagation();
        say(text);
      }}
    >
      <Icon name="volume-2" />
    </button>
  );
}
