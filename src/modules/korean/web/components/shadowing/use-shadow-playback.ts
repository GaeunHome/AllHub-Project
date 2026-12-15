import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { SPEECH_RATES, type SpeakEvents, type SpeechRateId } from "../../speech";

type Say = (text: string, rate?: number, events?: SpeakEvents) => boolean;

/** 交替播放 示範與自己的錄音輪流兩次 中間停一下 */
const ALTERNATE = ["demo", "mine", "demo", "mine"] as const;
const ALTERNATE_GAP_MS = 400;

type Playing = { mode: "demo" | "mine" | "alternate"; now: "demo" | "mine" } | null;

type PlaybackOptions = {
  say: Say;
  /** 示範念的句子 */
  text: string;
  rate: SpeechRateId;
  /** 自己的錄音 還沒錄是 null */
  mine: { url: string } | null;
};

/**
 * 示範 自己的錄音與交替播放 同時只放一個
 * 停下或開始新的播放時 generation 加一 晚到的結束事件與辨識結果對不上就不理
 */
export function useShadowPlayback({ say, text, rate, mine }: PlaybackOptions) {
  const [playing, setPlaying] = useState<Playing>(null);
  const [demoSeconds, setDemoSeconds] = useState<Partial<Record<SpeechRateId, number>>>({});
  const [listened, setListened] = useState(false);
  const [compared, setCompared] = useState(false);
  const tokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speed = SPEECH_RATES.find((option) => option.id === rate)!.rate;

  // 換句 卸載或 Activity 藏起頁面時停掉播放
  useLayoutEffect(
    () => () => {
      tokenRef.current++;
      window.speechSynthesis?.cancel();
      const audio = audioRef.current;
      audioRef.current = null;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
      setPlaying(null);
    },
    [],
  );

  const generation = useCallback(() => tokenRef.current, []);

  const stop = () => {
    tokenRef.current++;
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
    setPlaying(null);
  };

  /** 念示範 量念了多久 跟錄音比語速 */
  const playDemo = (token: number, then: () => void): boolean => {
    let startedAt = 0;
    return say(text, speed, {
      onStart: () => {
        startedAt = performance.now();
      },
      onEnd: (finished) => {
        if (token !== tokenRef.current) return;
        if (finished && startedAt > 0) setDemoSeconds((before) => ({ ...before, [rate]: (performance.now() - startedAt) / 1000 }));
        then();
      },
    });
  };

  const playMine = (token: number, then: () => void): boolean => {
    if (!mine) return false;
    audioRef.current ??= new Audio();
    const audio = audioRef.current;
    audio.src = mine.url;
    audio.onended = () => {
      if (token === tokenRef.current) then();
    };
    void audio.play().catch(() => {
      if (token === tokenRef.current) setPlaying(null);
    });
    return true;
  };

  const play = (mode: "demo" | "mine") => {
    stop();
    const token = tokenRef.current;
    const finish = () => setPlaying(null);
    if (!(mode === "demo" ? playDemo(token, finish) : playMine(token, finish))) return;
    setPlaying({ mode, now: mode });
    if (mode === "demo") setListened(true);
    else setCompared(true);
  };

  const alternate = () => {
    if (playing?.mode === "alternate") {
      stop();
      return;
    }
    stop();
    setListened(true);
    setCompared(true);
    const token = tokenRef.current;
    const run = (step: number) => {
      if (token !== tokenRef.current) return;
      const now = ALTERNATE[step];
      if (!now) {
        setPlaying(null);
        return;
      }
      const then = () => window.setTimeout(() => run(step + 1), ALTERNATE_GAP_MS);
      const started = now === "demo" ? playDemo(token, then) : playMine(token, then);
      setPlaying(started ? { mode: "alternate", now } : null);
    };
    run(0);
  };

  /** demoSeconds 是這個語速的示範念了幾秒 還沒念完過是 null listened compared 是步驟的聽過示範與比對過 */
  return { playing, demoSeconds: demoSeconds[rate] ?? null, listened, compared, generation, stop, play, alternate };
}
