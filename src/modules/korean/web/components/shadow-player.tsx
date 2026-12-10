"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { BackLink } from "@/core/ui/back-link";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { useToast } from "@/core/ui/toast";
import { SELF_RATINGS, compareSpoken, shadowItemId, shadowScore, type SelfScore } from "../../lib/shadowing-rules";
import { addPendingProgress, flushPending } from "../pending-answers";
import { asrPref, startListening, useLocalRecognition, type Listening, type LocalRecognition } from "../recognition";
import { useRecorder, type RecorderError } from "../recorder";
import { SPEECH_RATES, useKoreanVoice, type SpeakEvents, type SpeechRateId } from "../speech";
import { useSay } from "./speak-button";

/** source 是句子旁 i 圓圈寫的來源 alt 是另一種也標準的念法 note 是念法的說明 */
export type ShadowSentenceView = { ko: string; pron: string; alt?: string; note?: string; zh: string; source: string };

export type ShadowPlayerProps = {
  userId: string;
  set: { id: string; no: number; title: string; sentences: ShadowSentenceView[] };
  /** 照順序的下一組 最後一組是 null */
  next: { id: string; no: number; title: string } | null;
  /** 標題旁 i 圓圈的說明 */
  note: string;
};

type Say = (text: string, rate?: number, events?: SpeakEvents) => boolean;
type SaveState = "idle" | "saving" | "saved" | "failed";

/** 主卡上面的四個步驟 */
const SHADOW_STEPS = ["聽", "錄", "比對", "自評"] as const;

/** 交替播放 示範與自己的錄音輪流兩次 中間停一下 */
const ALTERNATE = ["demo", "mine", "demo", "mine"] as const;
const ALTERNATE_GAP_MS = 400;

const RECORDER_ERRORS: Record<RecorderError, [string, string]> = {
  unsupported: ["這個瀏覽器不能錄音", "換用新版的 Chrome、Safari 或 Firefox"],
  denied: ["沒有麥克風的權限", "到瀏覽器的網站設定允許麥克風，再按一次錄音"],
  "no-device": ["找不到麥克風", "接上麥克風再按一次錄音"],
  failed: ["錄音失敗", "請再按一次錄音"],
};

/** 一次一句 聽示範 錄自己的聲音 重播比對 自己評 每句都評完才存檔 */
export function ShadowPlayer({ userId, set, next, note }: ShadowPlayerProps) {
  const router = useRouter();
  const say = useSay(useKoreanVoice());
  const recognition = useLocalRecognition();
  const [index, setIndex] = useState(0);
  const [ratings, setRatings] = useState<(SelfScore | null)[]>(() => set.sentences.map(() => null));
  const [rate, setRate] = useState<SpeechRateId>("normal");
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState<SaveState>("idle");
  const total = set.sentences.length;

  const save = async (scores: SelfScore[]) => {
    addPendingProgress(userId, { item: shadowItemId(set.id), score: shadowScore(scores), at: new Date().toISOString() });
    setSaving("saving");
    const outcome = await flushPending(userId);
    setSaving(outcome.ok ? "saved" : "failed");
    if (outcome.ok) router.refresh();
  };

  const goNext = () => {
    if (index + 1 < total) {
      setIndex(index + 1);
      return;
    }
    setDone(true);
    void save(ratings.map((rating) => rating ?? 0));
  };

  const restart = () => {
    setIndex(0);
    setRatings(set.sentences.map(() => null));
    setDone(false);
    setSaving("idle");
  };

  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean">韓文學習</BackLink>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="kr-heading text-2xl sm:text-3xl">
              跟讀 第 {set.no} 組 {set.title}
            </h1>
            <InfoTip label="這一組的內容">{note}</InfoTip>
          </div>
          {!done && (
            <div className="flex items-center gap-2.5 font-semibold tabular-nums">
              <span aria-hidden="true" className="kr-shadow-progress">
                {set.sentences.map((sentence, i) => (
                  <span key={sentence.ko} data-done={i < index ? "" : undefined} data-now={i === index ? "" : undefined} />
                ))}
              </span>
              第 {index + 1} 句，共 {total} 句
            </div>
          )}
        </div>
      </div>
      {/* 站長選的樣稿 主卡照聽錄比對自評由上往下 右欄是這一組的句子與錄音的設定 手機上右欄排到下面 */}
      <div className="kr-shadow">
        {done ? (
          <Finished setNo={set.no} ratings={ratings} saving={saving} next={next} onRestart={restart} />
        ) : (
          <SentenceStep
            // 換句時整個重來 錄音與辨識的結果跟著卸載清掉
            key={index}
            sentence={set.sentences[index]}
            last={index + 1 === total}
            focusOnMount={index > 0}
            rate={rate}
            onRate={setRate}
            say={say}
            recognition={recognition}
            rating={ratings[index]}
            onRating={(score) => setRatings(ratings.map((rating, i) => (i === index ? score : rating)))}
            onNext={goNext}
          />
        )}
        <aside aria-label="這一組" className="page-stack gap-6">
          <section aria-labelledby="kr-shadow-list" className="card stack">
            <h2 id="kr-shadow-list" className="kr-heading text-lg">
              這一組的句子
            </h2>
            <ol className="kr-shadow-list">
              {set.sentences.map((sentence, i) => (
                <li key={sentence.ko} data-done={done || i < index ? "" : undefined} data-now={!done && i === index ? "" : undefined} aria-current={!done && i === index ? "step" : undefined}>
                  <span aria-hidden="true" className="kr-lesson-no">
                    {i + 1}
                  </span>
                  <span lang="ko" className="kr-display truncate">
                    {sentence.ko}
                  </span>
                  {(done || i < index) && <Icon name="check" className="kr-lesson-mark size-4" />}
                </li>
              ))}
            </ol>
          </section>
          <section aria-label="錄音與辨識" className="card stack">
            <RecognitionSwitch recognition={recognition} />
            <p className="kr-privacy">
              <Icon name="shield-check" className="size-4 shrink-0" />
              錄音只留在這個分頁，不上傳也不存檔，換句就清掉。
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

type Playing = { mode: "demo" | "mine" | "alternate"; now: "demo" | "mine" } | null;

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

function SentenceStep({ sentence, last, focusOnMount, rate, onRate, say, recognition, rating, onRating, onNext }: StepProps) {
  const toast = useToast();
  const recorder = useRecorder();
  const asrOn = asrPref.useValue();
  const [playing, setPlaying] = useState<Playing>(null);
  const [demoSeconds, setDemoSeconds] = useState<Partial<Record<SpeechRateId, number>>>({});
  const [heard, setHeard] = useState<{ text: string; error: string | null } | null>(null);
  const [listened, setListened] = useState(false);
  const [compared, setCompared] = useState(false);
  const tokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listeningRef = useRef<Listening | null>(null);
  const demoRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const speed = SPEECH_RATES.find((option) => option.id === rate)!.rate;
  const mine = recorder.recording;
  const recordingNow = recorder.phase !== "idle";

  // 按下一句後焦點移到新句子的聽示範 不掉到 body
  useEffect(() => {
    if (focusOnMount) demoRef.current?.focus();
  }, [focusOnMount]);

  // 換句 卸載或 Activity 藏起頁面時停掉播放與辨識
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
      listeningRef.current?.abort();
      listeningRef.current = null;
      setPlaying(null);
    },
    [],
  );

  // 錄音停了 不管是按停止還是太久自己停 辨識跟著停 拿結果跟原句比
  useEffect(() => {
    if (recorder.phase !== "idle" || !listeningRef.current) return;
    const listening = listeningRef.current;
    listeningRef.current = null;
    const token = tokenRef.current;
    void listening.stop().then((result) => {
      if (token === tokenRef.current) setHeard(result);
    });
  }, [recorder.phase]);

  const stopPlayback = () => {
    tokenRef.current++;
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
    setPlaying(null);
  };

  /** 念示範 量念了多久 跟錄音比語速 */
  const playDemo = (token: number, then: () => void): boolean => {
    let startedAt = 0;
    return say(sentence.ko, speed, {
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
    stopPlayback();
    const token = tokenRef.current;
    const finish = () => setPlaying(null);
    if (!(mode === "demo" ? playDemo(token, finish) : playMine(token, finish))) return;
    setPlaying({ mode, now: mode });
    if (mode === "demo") setListened(true);
    else setCompared(true);
  };

  const alternate = () => {
    if (playing?.mode === "alternate") {
      stopPlayback();
      return;
    }
    stopPlayback();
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

  const record = async () => {
    if (recorder.phase === "recording") {
      recorder.stop();
      return;
    }
    if (recorder.phase === "starting") return;
    stopPlayback();
    setHeard(null);
    const ctor = asrOn && recognition.status === "available" ? recognition.ctor : null;
    const error = await recorder.start((stream) => {
      if (ctor) listeningRef.current = startListening(ctor, stream.getAudioTracks()[0] ?? null);
    });
    if (error) toast.warning(...RECORDER_ERRORS[error]);
  };

  const longest = Math.max(demoSeconds[rate] ?? 0, mine?.voicedSeconds ?? mine?.seconds ?? 0);
  const fraction = (seconds: number | undefined | null) => (seconds && longest > 0 ? seconds / longest : 1);
  const mineSeconds = mine ? (mine.voicedSeconds ?? mine.seconds) : null;
  const elapsed = Math.floor(recorder.elapsed / 1000);

  // 四個步驟 做過的打勾 第一個還沒做的是現在這一步
  const steps = [listened, Boolean(mine), compared, rating !== null];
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
        <button ref={demoRef} type="button" className="btn-primary" disabled={recordingNow} onClick={() => play("demo")}>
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
          <WaveRow label="示範" tone="model" seconds={demoSeconds[rate] ?? null} fraction={fraction(demoSeconds[rate])} bars={syllableBars(sentence.ko)} playing={playing?.now === "demo"} disabled={recordingNow} playLabel="播放示範" onPlay={() => play("demo")} />
          <WaveRow label="我的" tone="me" seconds={mineSeconds} fraction={fraction(mineSeconds)} bars={mine ? (mine.bars ?? []) : null} playing={playing?.now === "mine"} disabled={!mine || recordingNow} playLabel="播放我的錄音" onPlay={() => play("mine")} />
          <div>
            <button type="button" className="btn-secondary btn-sm" disabled={!mine || recordingNow} onClick={alternate}>
              <Icon name="repeat" className="size-4" />
              {playing?.mode === "alternate" ? "停止交替" : "交替播放"}
            </button>
          </div>
        </div>
      </div>
      <RecognitionResult recognition={recognition} on={asrOn} heard={heard} target={sentence.ko} />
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

const recognitionShown = (status: LocalRecognition["status"]) => status === "available" || status === "downloadable" || status === "downloading";

/** 只在保證裝置上辨識的瀏覽器出現 預設關 存在這台裝置 放在右欄 */
function RecognitionSwitch({ recognition }: { recognition: LocalRecognition }) {
  const toast = useToast();
  const statusId = useId();
  const on = asrPref.useValue();
  const { status } = recognition;
  if (!recognitionShown(status)) return null;

  const toggle = async () => {
    if (on) {
      asrPref.save(false);
      return;
    }
    asrPref.save(true);
    // 第一次要下載語言包 瀏覽器規定要在使用者按下去時開始
    if (status === "downloadable" && !(await recognition.install())) toast.warning("語言包下載失敗", "請稍後再打開一次");
  };

  const text = !on ? (status === "available" ? "關著，只用耳朵比對" : "關著，打開時要先下載韓文的辨識語言包（幾十到幾百 MB）") : status === "available" ? "開著，錄音時在這台裝置上一起辨識" : status === "downloading" ? "韓文語言包下載中，好了才會辨識" : "要先下載韓文語言包，關掉再打開一次";

  return (
    <div className="kr-asr">
      <button type="button" role="switch" aria-checked={on} aria-describedby={statusId} className="kr-asr-switch" onClick={() => void toggle()}>
        <span aria-hidden="true" className="switch-visual" />
        <b>語音辨識</b>
      </button>
      <InfoTip label="語音辨識">只在這台裝置上辨識 不送到雲端 結果也不存檔</InfoTip>
      <p id={statusId} className="kr-asr-status">
        {text}
      </p>
    </div>
  );
}

/** 辨識開著而且錄完時 在主卡寫哪些字沒對上 */
function RecognitionResult({ recognition, on, heard, target }: { recognition: LocalRecognition; on: boolean; heard: { text: string; error: string | null } | null; target: string }) {
  if (!recognitionShown(recognition.status) || !on || !heard) return null;
  const result = !heard.error && heard.text ? compareSpoken(target, heard.text) : null;
  return (
    <div role="status" className="stack gap-1.5">
      {result ? (
        <>
          <p lang="ko" className="kr-diff">
            {result.parts.map((part, i) =>
              part.miss ? (
                <span key={i} className="kr-miss">
                  {part.text}
                </span>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </p>
          <p>
            {result.missed.length === 0 ? (
              "每個字都對上了"
            ) : (
              <>
                沒對上的字：<span lang="ko">{result.missed.join("、")}</span>
              </>
            )}
          </p>
        </>
      ) : (
        <p>這次沒有辨識出來，再錄一次試試</p>
      )}
    </div>
  );
}

const SAVE_TEXT: Record<SaveState, string> = { idle: "", saving: "存檔中…", saved: "已存檔", failed: "還沒存檔，下次打開韓文學習時會再送一次" };

function Finished({ setNo, ratings, saving, next, onRestart }: { setNo: number; ratings: (SelfScore | null)[]; saving: SaveState; next: ShadowPlayerProps["next"]; onRestart: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 最後一句的看結果按鈕不見了 焦點移到結果的標題
  useEffect(() => headingRef.current?.focus(), []);
  const count = (score: SelfScore) => ratings.filter((rating) => rating === score).length;
  return (
    <section aria-labelledby="kr-shadow-done" className="card stack">
      <h2 id="kr-shadow-done" ref={headingRef} tabIndex={-1} className="kr-heading text-lg">
        練完第 {setNo} 組
      </h2>
      <div className="kr-today">
        {[...SELF_RATINGS].reverse().map((option) => (
          <div key={option.score} className="kr-today-cell">
            <b>{count(option.score)}</b>
            <span>{option.label}</span>
          </div>
        ))}
      </div>
      <p role="status">{SAVE_TEXT[saving]}</p>
      <div className="button-row">
        <button type="button" className="btn-secondary" onClick={onRestart}>
          這組再練一次
        </button>
        {next && (
          <Link href={`/korean/shadowing?set=${next.id}`} className="btn-primary">
            下一組：{next.title}
          </Link>
        )}
        <Link href="/korean" className={next ? "btn-secondary" : "btn-primary"}>
          回到韓文學習
        </Link>
      </div>
    </section>
  );
}
