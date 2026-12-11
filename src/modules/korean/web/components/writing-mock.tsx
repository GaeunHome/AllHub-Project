"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackLink } from "@/core/ui/back-link";
import { useClientValue } from "@/core/ui/client-value";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { useClockStep } from "@/core/ui/live-clock";
import { useToast } from "@/core/ui/toast";
import { formatClock, isTimeUp, pauseClock, remainingMs, resumeClock, startClock, type ExamClock } from "../../lib/topik-rules";
import { MOCK_WRITING_MINUTES, countCells, lengthItemScore, lengthState, mockItemId, writingItemId, writingLengthItemId, type ChartPrompt, type EssayPrompt, type WritingScore } from "../../lib/writing-rules";
import { addPendingProgress, flushPending } from "../pending-answers";
import { clearWritingMock, parseWritingMock, rawWritingMock, writeWritingMock, writingMockHref, type WritingMockSession } from "../writing-drafts";
import { ChartFigure, EssayBox, PromptAsk } from "./writing-prompt";
import { SelfRating, TextResult, type SaveState } from "./writing-result";
import { ManuscriptSheet } from "./writing-sheet";

type Part = "chart" | "essay";

type WritingMockProps = {
  userId: string;
  seed: number;
  chart: ChartPrompt;
  essay: EssayPrompt;
  /** 換一份的網址 每次打開給新的種子 */
  retakeHref: string;
  note: string;
};

type Finished = { texts: Record<Part, string>; at: Date; usedMs: number };

/** 定時把剩下的時間存起來 */
const SAVE_EVERY_MS = 15_000;

/** 53 加 54 一起寫 50 分鐘 時間到自動交卷 寫的時候沒有寫法提示 */
export function WritingMock({ userId, seed, chart, essay, retakeHref, note }: WritingMockProps) {
  const toast = useToast();
  const [session, setSession] = useState<WritingMockSession | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const submitted = useRef(false);

  const begin = (from: WritingMockSession | null) => {
    const now = Date.now();
    submitted.current = false;
    setSession(from ? { ...from, clock: resumeClock(from.clock, now) } : { seed, chart: chart.id, essay: essay.id, texts: { chart: "", essay: "" }, clock: startClock(MOCK_WRITING_MINUTES * 60_000, now) });
  };

  const submit = (timeUp: boolean) => {
    if (!session || submitted.current) return;
    submitted.current = true;
    const at = new Date();
    const usedMs = MOCK_WRITING_MINUTES * 60_000 - remainingMs(session.clock, at.getTime());
    const parts = [
      { prompt: chart.id, cells: countCells(session.texts.chart) },
      { prompt: essay.id, cells: countCells(session.texts.essay) },
    ];
    // 模擬寫作的字數與題型練習的字數同一次交卷 時間一樣
    addPendingProgress(userId, ...parts.flatMap(({ prompt, cells }) => [{ item: mockItemId(prompt), score: lengthItemScore(cells), at: at.toISOString() }, { item: writingLengthItemId(prompt), score: lengthItemScore(cells), at: at.toISOString() }]));
    clearWritingMock(userId);
    setSession(null);
    setFinished({ texts: session.texts, at, usedMs });
    if (timeUp) toast.warning("時間到了", "已經自動交卷");
    window.scrollTo({ top: 0 });
    void flushPending(userId);
  };

  if (finished) return <MockResult userId={userId} chart={chart} essay={essay} finished={finished} retakeHref={retakeHref} note={note} />;
  if (!session) return <MockIntro userId={userId} seed={seed} chart={chart.id} essay={essay.id} note={note} onStart={begin} />;
  return <MockDesk userId={userId} chart={chart} essay={essay} session={session} setSession={setSession} submittedRef={submitted} onSubmit={submit} note={note} />;
}

function MockHeader({ note }: { note: string }) {
  return (
    <div className="stack gap-3">
      <div>
        <BackLink href="/korean/writing">TOPIK II 寫作</BackLink>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="kr-heading text-2xl sm:text-3xl">模擬寫作</h1>
        <InfoTip label="題目的來源">{note}</InfoTip>
      </div>
    </div>
  );
}

type MockIntroProps = { userId: string; seed: number; chart: string; essay: string; note: string; onStart: (from: WritingMockSession | null) => void };

/** 存著的那一份只在開始前讀 寫的時候每打一個字都存 不讓整頁跟著重畫 */
function MockIntro({ userId, seed, chart, essay, note, onStart }: MockIntroProps) {
  const raw = useClientValue(() => rawWritingMock(userId), null);
  const stored = useMemo(() => parseWritingMock(raw), [raw]);
  const resumable = stored && stored.seed === seed && stored.chart === chart && stored.essay === essay ? stored : null;
  const other = stored && !resumable ? stored : null;
  return (
    <div className="page-stack gap-6">
      <MockHeader note={note} />
      <section aria-labelledby="kr-wr-mock-rules" className="card stack">
        <h2 id="kr-wr-mock-rules" className="kr-heading text-lg">
          開始前
        </h2>
        <ul className="kr-topik-rules">
          <li>第 53 題圖表說明與第 54 題論述文一起寫，一共 {MOCK_WRITING_MINUTES} 分鐘</li>
          <li>跟正式考試一樣，寫的時候沒有寫法提示</li>
          <li>時間到會自動交卷；離開這一頁時暫停計時，寫的字存在這台裝置，回來可以繼續</li>
          <li>交卷後看範文、自己檢查與自評，字數與自評存在帳號</li>
        </ul>
        {other && (
          <p className="notice">
            還有一份沒交卷的模擬寫作，開始這一份會放棄它。
            <Link href={writingMockHref(other)} className="link">
              繼續那一份
            </Link>
          </p>
        )}
        <div className="button-row">
          {resumable ? (
            <>
              <button type="button" className="btn-primary" onClick={() => onStart(resumable)}>
                繼續寫（剩 {formatClock(remainingMs(resumable.clock, 0))}）
              </button>
              <button type="button" className="btn-secondary" onClick={() => onStart(null)}>
                重新開始
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary" onClick={() => onStart(null)}>
              開始
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

type MockDeskProps = {
  userId: string;
  chart: ChartPrompt;
  essay: EssayPrompt;
  session: WritingMockSession;
  setSession: (update: (session: WritingMockSession | null) => WritingMockSession | null) => void;
  submittedRef: { current: boolean };
  onSubmit: (timeUp: boolean) => void;
  note: string;
};

function MockDesk({ userId, chart, essay, session, setSession, submittedRef, onSubmit, note }: MockDeskProps) {
  const dialog = useDialog();
  const latest = useRef(session);
  const hiddenAt = useRef<number | null>(null);
  // 藏起來到補回時間之前 時鐘還是舊的 這段時間不算時間到也不存
  const paused = useRef(false);

  // 存的時鐘一律是暫停的 改了字就存 剩下的時間由 MockAutosave 定時存
  const save = useCallback(() => {
    if (!submittedRef.current && !paused.current) writeWritingMock(userId, { ...latest.current, clock: pauseClock(latest.current.clock, Date.now()) });
  }, [userId, submittedRef]);
  const timeUp = useCallback(
    (byTime: boolean) => {
      if (!paused.current) onSubmit(byTime);
    },
    [onSubmit],
  );
  useEffect(() => {
    latest.current = session;
    save();
  }, [session, save]);

  // 離開這一頁 關掉分頁或 Activity 藏起頁面時暫停計時 回來時把藏起來的時間補回去
  useEffect(() => {
    const hidden = hiddenAt.current;
    hiddenAt.current = null;
    const resume =
      hidden === null
        ? undefined
        : window.setTimeout(() => {
            const gap = Date.now() - hidden;
            setSession((current) => (current && current.clock.since !== null ? { ...current, clock: { ...current.clock, since: current.clock.since + gap } } : current));
            paused.current = false;
          }, 0);
    const pause = () => {
      if (!submittedRef.current && !paused.current) writeWritingMock(userId, { ...latest.current, clock: pauseClock(latest.current.clock, Date.now()) });
    };
    window.addEventListener("pagehide", pause);
    return () => {
      window.clearTimeout(resume);
      window.removeEventListener("pagehide", pause);
      hiddenAt.current = Date.now();
      pause();
      paused.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在掛上與藏起來時跑，寫的字由上面那個存
  }, []);

  const change = (part: Part, value: string) => setSession((current) => current && { ...current, texts: { ...current.texts, [part]: value } });
  const chartCount = countCells(session.texts.chart);
  const essayCount = countCells(session.texts.essay);

  return (
    <div className="page-stack gap-6">
      <MockHeader note={note} />
      <div className="kr-wr-bar kr-wr-bar-mock" data-state="ok">
        <p className="kr-wr-count-line flex-col">
          <span className="tabular-nums">53 題 {chartCount} 字</span>
          <span className="tabular-nums">54 題 {essayCount} 字</span>
        </p>
        <MockTimer clock={session.clock} onSubmit={timeUp} />
        <button {...dialog.triggerProps} className="btn-primary kr-wr-submit">
          交卷
        </button>
      </div>
      <MockAutosave save={save} />
      <MockPart part="chart" prompt={chart} text={session.texts.chart} count={chartCount} onChange={change} />
      <MockPart part="essay" prompt={essay} text={session.texts.essay} count={essayCount} onChange={change} />
      <Dialog {...dialog.dialogProps} title="交卷" size="sm">
        <div className="stack">
          <p>
            53 題 {chartCount} 字、54 題 {essayCount} 字。
          </p>
          <p>
            交卷後就不能再改，剩下的時間是 <MockTimeLeft clock={session.clock} />。
          </p>
          <div className="button-row justify-end">
            <button type="button" className="btn-secondary" onClick={dialog.close}>
              繼續寫
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                dialog.close();
                onSubmit(false);
              }}
            >
              交卷
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function MockPart({ part, prompt, text, count, onChange }: { part: Part; prompt: ChartPrompt | EssayPrompt; text: string; count: number; onChange: (part: Part, value: string) => void }) {
  const state = lengthState(prompt.type, count);
  const id = `kr-wr-mock-${part}`;
  return (
    <div className="kr-wr-desk">
      <section aria-label={`第 ${prompt.type} 題`} className="card stack kr-wr-q">
        <PromptAsk prompt={prompt} />
        {prompt.type === 53 ? <ChartFigure prompt={prompt} /> : <EssayBox prompt={prompt} />}
      </section>
      <section aria-labelledby={id} className="card stack kr-wr-a">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={id} className="kr-heading text-lg">
            第 {prompt.type} 題的答案
          </h2>
          <span className={`chip tabular-nums ${state === "ok" ? "chip-success" : ""}`}>
            {count} 字 / {prompt.type === 53 ? "200–300" : "600–700"} 字
          </span>
        </div>
        <textarea className="input kr-wr-textarea" lang="ko" aria-label={`第 ${prompt.type} 題的答案`} rows={prompt.type === 54 ? 16 : 9} value={text} onChange={(event) => onChange(part, event.target.value)} spellCheck={false} />
        <details className="disclosure kr-wr-preview">
          <summary>原稿紙預覽</summary>
          <ManuscriptSheet text={text} type={prompt.type} />
        </details>
      </section>
    </div>
  );
}

/** 倒數自己每秒重畫 時間到自動交卷 */
function MockTimer({ clock, onSubmit }: { clock: ExamClock; onSubmit: (timeUp: boolean) => void }) {
  const now = useClockStep(1000);
  const left = now === null ? clock.leftMs : remainingMs(clock, now);
  useEffect(() => {
    if (now !== null && isTimeUp(clock, now)) onSubmit(true);
  }, [now, clock, onSubmit]);
  return (
    <p className="kr-wr-timer" data-over={left < 5 * 60_000 ? "" : undefined}>
      <Icon name="timer" className="size-4" />
      <span>剩下</span>
      <b role="timer" aria-label="剩下的時間">
        {formatClock(left)}
      </b>
    </p>
  );
}

function MockTimeLeft({ clock }: { clock: ExamClock }) {
  const now = useClockStep(1000);
  return formatClock(now === null ? clock.leftMs : remainingMs(clock, now));
}

function MockAutosave({ save }: { save: () => void }) {
  const slot = useClockStep(SAVE_EVERY_MS);
  useEffect(() => {
    if (slot !== null) save();
  }, [slot, save]);
  return null;
}

/** 交卷後兩題各看範文 自己檢查 各自自評 */
function MockResult({ userId, chart, essay, finished, retakeHref, note }: { userId: string; chart: ChartPrompt; essay: EssayPrompt; finished: Finished; retakeHref: string; note: string }) {
  const [ratings, setRatings] = useState<Record<Part, WritingScore | null>>({ chart: null, essay: null });
  const [saves, setSaves] = useState<Record<Part, SaveState>>({ chart: "idle", essay: "idle" });
  const rate = async (part: Part, prompt: string, score: WritingScore) => {
    if (saves[part] === "saving" || saves[part] === "saved") return;
    setRatings((now) => ({ ...now, [part]: score }));
    addPendingProgress(userId, { item: writingItemId(prompt), score, at: new Date().toISOString() });
    setSaves((now) => ({ ...now, [part]: "saving" }));
    const outcome = await flushPending(userId);
    setSaves((now) => ({ ...now, [part]: outcome.ok ? "saved" : "failed" }));
  };
  return (
    <div className="page-stack gap-6">
      <MockHeader note={note} />
      <p role="status" className="kr-heading text-xl">
        交卷了，用了 {formatClock(finished.usedMs)}
      </p>
      {(
        [
          ["chart", chart],
          ["essay", essay],
        ] as const
      ).map(([part, prompt]) => (
        <section key={part} aria-labelledby={`kr-wr-result-${part}`} className="stack gap-4">
          <h2 id={`kr-wr-result-${part}`} className="kr-heading text-xl">
            第 {prompt.type} 題
          </h2>
          <TextResult prompt={prompt} text={finished.texts[part]} count={countCells(finished.texts[part])} usedMs={null} idPrefix={`kr-wr-${part}`} />
          <div className="card">
            <SelfRating value={ratings[part]} save={saves[part]} onRate={(score) => void rate(part, prompt.id, score)} />
          </div>
        </section>
      ))}
      <div className="button-row">
        <Link href={retakeHref} className="btn-primary">
          再寫一份
        </Link>
        <Link href="/korean/writing" className="btn-secondary">
          回寫作首頁
        </Link>
      </div>
    </div>
  );
}
