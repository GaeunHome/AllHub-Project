"use client";

import { useEffect, useId, useRef } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { useToast } from "@/core/ui/toast";
import { SELF_RATINGS, type SelfScore } from "../../../lib/shadowing-rules";
import type { LocalRecognition } from "../../recognition";
import { useRecorder, type RecorderError } from "../../recorder";
import { SPEECH_RATES, type SpeakEvents, type SpeechRateId } from "../../speech";
import { useShadowListening } from "./use-shadow-listening";
import { useShadowPlayback } from "./use-shadow-playback";
import { RecognitionResult } from "./shadow-recognition";

/** source 是句子旁 i 圓圈寫的來源 alt 是另一種也標準的念法 note 是念法的說明 */
export type ShadowSentenceView = { ko: string; pron: string; alt?: string; note?: string; zh: string; source: string };

type Say = (text: string, rate?: number, events?: SpeakEvents) => boolean;

/** 主卡上面的四個步驟 */
const SHADOW_STEPS = ["聽", "錄", "比對", "自評"] as const;

const RECORDER_ERRORS: Record<RecorderError, [string, string]> = {
  unsupported: ["這個瀏覽器不能錄音", "換用新版的 Chrome、Safari 或 Firefox"],
  denied: ["沒有麥克風的權限", "到瀏覽器的網站設定允許麥克風，再按一次錄音"],
  "no-device": ["找不到麥克風", "接上麥克風再按一次錄音"],
  failed: ["錄音失敗", "請再按一次錄音"],
};

type StepProps = {
  sentence: ShadowSentenceView;
  last: boolean;
  focusOnMount: boolean;
  rate: SpeechRateId;
  onRate: (rate: SpeechRateId) => void;
  say: Say;
  recognition: LocalRecognition;
  rating: SelfScore | null;
  onRating: (score: SelfScore) => void;
  onNext: () => void;
};

export function SentenceStep({ sentence, last, focusOnMount, rate, onRate, say, recognition, rating, onRating, onNext }: StepProps) {
  const toast = useToast();
  const recorder = useRecorder();
  const mine = recorder.recording;
  const playback = useShadowPlayback({ say, text: sentence.ko, rate, mine });
  const listening = useShadowListening(recognition, recorder.phase, playback.generation);
  const { playing, demoSeconds } = playback;
  const demoRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const recordingNow = recorder.phase !== "idle";

  // 按下一句後焦點移到新句子的聽示範 不掉到 body
  useEffect(() => {
    if (focusOnMount) demoRef.current?.focus();
  }, [focusOnMount]);

  const record = async () => {
    if (recorder.phase === "recording") {
      recorder.stop();
      return;
    }
    if (recorder.phase === "starting") return;
    playback.stop();
    const error = await recorder.start(listening.prepare());
    if (error) toast.warning(...RECORDER_ERRORS[error]);
  };

  const longest = Math.max(demoSeconds ?? 0, mine?.voicedSeconds ?? mine?.seconds ?? 0);
  const fraction = (seconds: number | undefined | null) => (seconds && longest > 0 ? seconds / longest : 1);
  const mineSeconds = mine ? (mine.voicedSeconds ?? mine.seconds) : null;
  const elapsed = Math.floor(recorder.elapsed / 1000);

  // 四個步驟 做過的打勾 第一個還沒做的是現在這一步
  const steps = [playback.listened, Boolean(mine), playback.compared, rating !== null];
  const now = steps.indexOf(false);

  return (
    <section aria-labelledby={headingId} className="card stack">
      <h2 id={headingId} className="sr-only">
        這一句
      </h2>
      <ol aria-hidden="true" className="kr-shadow-steps">
        {SHADOW_STEPS.map((label, i) => (
          <li key={label} data-done={steps[i] ? "" : undefined} data-now={i === now ? "" : undefined}>
            {label}
          </li>
        ))}
      </ol>
      <div className="stack gap-1">
        <p lang="ko" className="kr-shadow-sent">
          {sentence.ko}
        </p>
        <p lang="ko" className="kr-shadow-pron">
          [{sentence.pron}]
        </p>
        {sentence.alt && (
          <p>
            也可以念 <span lang="ko">[{sentence.alt}]</span>
          </p>
        )}
        {sentence.note && <p>{sentence.note}</p>}
        <div className="flex items-center gap-1.5 font-semibold">
          <span>{sentence.zh}</span>
          <InfoTip label="句子來源">{sentence.source}</InfoTip>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <button ref={demoRef} type="button" className="btn-primary" disabled={recordingNow} onClick={() => playback.play("demo")}>
          <Icon name="play" className="size-4" />
          聽示範
        </button>
        <div role="group" aria-label="示範的語速" className="segmented">
          {SPEECH_RATES.map((option) => (
            <button key={option.id} type="button" aria-pressed={option.id === rate} onClick={() => onRate(option.id)} className="segmented-option">
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="kr-shadow-rec">
        <div className="kr-rec">
          <button type="button" className="kr-rec-button" aria-label={recorder.phase === "recording" ? "停止錄音" : "開始錄音"} onClick={() => void record()}>
            <span aria-hidden="true" className={recorder.phase === "recording" ? "kr-rec-stop" : "kr-rec-dot"} />
          </button>
          <span aria-hidden="true" className="kr-rec-time">
            {recorder.phase === "recording" ? `錄音中 ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : recorder.phase === "starting" ? "等麥克風…" : mine ? "錄好了，再按一次重錄" : "按下開始錄音"}
          </span>
          <span role="status" className="sr-only">
            {recorder.phase === "recording" ? "錄音中，再按一次停止" : mine ? "錄好了" : ""}
          </span>
        </div>
        <div className="stack min-w-0 gap-2.5">
          <WaveRow label="示範" tone="model" seconds={demoSeconds} fraction={fraction(demoSeconds)} bars={syllableBars(sentence.ko)} playing={playing?.now === "demo"} disabled={recordingNow} playLabel="播放示範" onPlay={() => playback.play("demo")} />
          <WaveRow label="我的" tone="me" seconds={mineSeconds} fraction={fraction(mineSeconds)} bars={mine ? (mine.bars ?? []) : null} playing={playing?.now === "mine"} disabled={!mine || recordingNow} playLabel="播放我的錄音" onPlay={() => playback.play("mine")} />
          <div>
            <button type="button" className="btn-secondary btn-sm" disabled={!mine || recordingNow} onClick={playback.alternate}>
              <Icon name="repeat" className="size-4" />
              {playing?.mode === "alternate" ? "停止交替" : "交替播放"}
            </button>
          </div>
        </div>
      </div>
      <RecognitionResult recognition={recognition} on={listening.on} heard={listening.heard} target={sentence.ko} />
      <div className="kr-shadow-rate">
        <h3 className="kr-heading">自己覺得</h3>
        <div role="group" aria-label="自己覺得" className="kr-self">
          {SELF_RATINGS.map((option) => (
            <button key={option.score} type="button" className="kr-self-button" aria-pressed={rating === option.score} onClick={() => onRating(option.score)}>
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn-primary" disabled={rating === null} onClick={onNext}>
          {last ? "看結果" : "下一句"}
        </button>
      </div>
    </section>
  );
}

/** 示範的聲音拿不到 一個字畫一條 有收音的高一點 空白留空 只看得出節奏與長度 */
function syllableBars(text: string): (number | null)[] {
  return [...text].flatMap((char) => {
    if (char === " ") return [null];
    const code = char.codePointAt(0)!;
    if (code < 0xac00 || code > 0xd7a3) return [];
    return [(code - 0xac00) % 28 === 0 ? 0.55 : 0.8];
  });
}

type WaveRowProps = {
  label: string;
  tone: "model" | "me";
  seconds: number | null;
  /** 兩段裡較長的那段算全寬 */
  fraction: number;
  /** null 是還沒錄 空陣列是錄好了還在解碼 */
  bars: (number | null)[] | null;
  playing: boolean;
  disabled: boolean;
  playLabel: string;
  onPlay: () => void;
};

const WAVE_WIDTH = 300;
const WAVE_HEIGHT = 40;
/** 示範一個字一條 字少時條也不會變成方塊 */
const BAR_MAX_WIDTH = 5;

function WaveRow({ label, tone, seconds, fraction, bars, playing, disabled, playLabel, onPlay }: WaveRowProps) {
  const width = WAVE_WIDTH * Math.min(1, Math.max(0.2, fraction));
  const slot = bars && bars.length > 0 ? width / bars.length : 0;
  return (
    <div className="kr-wave" data-playing={playing ? "" : undefined}>
      <span className="kr-wave-label">
        <b>{label}</b>
        {seconds !== null && <span className="tabular-nums">{seconds.toFixed(1)} 秒</span>}
      </span>
      <svg viewBox={`0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className="kr-wave-svg" data-tone={tone}>
        {bars === null || bars.length === 0 ? (
          <line x1="0" x2={WAVE_WIDTH} y1={WAVE_HEIGHT / 2} y2={WAVE_HEIGHT / 2} className="kr-wave-empty" />
        ) : (
          bars.map((bar, i) => {
            if (bar === null) return null;
            const height = Math.max(3, bar * (WAVE_HEIGHT - 4));
            const barWidth = Math.max(1, Math.min(BAR_MAX_WIDTH, slot * 0.7));
            return <rect key={i} x={i * slot + (slot - barWidth) / 2} y={(WAVE_HEIGHT - height) / 2} width={barWidth} height={height} rx="1.5" />;
          })
        )}
      </svg>
      <button type="button" className="btn-secondary btn-icon" aria-label={playLabel} disabled={disabled} onClick={onPlay}>
        <Icon name="play" />
      </button>
    </div>
  );
}
