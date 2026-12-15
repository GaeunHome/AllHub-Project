"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackLink } from "@/core/ui/back-link";
import { useClientValue } from "@/core/ui/client-value";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { useClockStep } from "@/core/ui/live-clock";
import { useToast } from "@/core/ui/toast";
import { formatClock } from "../../../lib/topik-rules";
import { WRITING_TIPS, countCells, findWritingType, lengthItemScore, writingItemId, writingLengthItemId, type BlankMark, type WritingPrompt, type WritingScore } from "../../../lib/writing-rules";
import { addPendingProgress, flushPending } from "../../pending-answers";
import { clearDraft, parseDrafts, rawDrafts, saveDraft } from "../../writing-drafts";
import { PromptAsk, ChartFigure, EssayBox, FillPassage } from "./writing-prompt";
import { FillResult, SelfRating, TextResult, type SaveState } from "./writing-result";
import { CountBar, ManuscriptSheet, SheetLegend } from "./writing-sheet";

type WritingPracticeProps = {
  userId: string;
  prompt: WritingPrompt;
  /** 這一題是這個題型的第幾題 */
  position: { no: number; total: number };
  nextHref: string | null;
  /** 標題旁 i 圓圈的說明 */
  note: string;
};

const EMPTY_BLANKS: Record<BlankMark, string> = { "㉠": "", "㉡": "" };

type Done = { at: Date; usedMs: number | null; text: string; blanks: Record<BlankMark, string>; count: number };

/** 一題一頁 寫的時候存在這台裝置 交卷後看參考答案或範文 自己檢查與自評 */
export function WritingPractice({ userId, prompt, position, nextHref, note }: WritingPracticeProps) {
  const router = useRouter();
  const toast = useToast();
  const type = findWritingType(prompt.type)!;
  const raw = useClientValue(() => rawDrafts(userId), null);
  const stored = parseDrafts(raw)[prompt.id];
  const [text, setText] = useState<string | null>(null);
  const [blanks, setBlanks] = useState<Record<BlankMark, string> | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [rating, setRating] = useState<WritingScore | null>(null);
  const [save, setSave] = useState<SaveState>("idle");
  const fill = prompt.type === 51 || prompt.type === 52;
  const shownText = text ?? (stored?.kind === "text" ? stored.text : "");
  const shownBlanks = blanks ?? (stored?.kind === "blanks" ? stored.blanks : EMPTY_BLANKS);
  const count = countCells(shownText);

  // 第一次打字才開始計時 打開頁面看題目不算
  const touch = () => {
    if (startedAt === null) setStartedAt(Date.now());
  };
  const changeText = (value: string) => {
    touch();
    setText(value);
    saveDraft(userId, prompt.id, { kind: "text", text: value, savedAt: Date.now() });
  };
  const changeBlank = (mark: BlankMark, value: string) => {
    touch();
    const next = { ...shownBlanks, [mark]: value };
    setBlanks(next);
    saveDraft(userId, prompt.id, { kind: "blanks", blanks: next, savedAt: Date.now() });
  };

  const submit = () => {
    const empty = fill ? shownBlanks["㉠"].trim() === "" && shownBlanks["㉡"].trim() === "" : shownText.trim() === "";
    if (empty) {
      toast.warning("還沒寫", "寫好再交卷");
      return;
    }
    const at = new Date();
    if (!fill) addPendingProgress(userId, { item: writingLengthItemId(prompt.id), score: lengthItemScore(count), at: at.toISOString() });
    clearDraft(userId, prompt.id);
    setDone({ at, usedMs: startedAt === null ? null : at.getTime() - startedAt, text: shownText, blanks: shownBlanks, count });
    window.scrollTo({ top: 0 });
  };

  // 一題只送一次自評 存好了再按不會多算一次
  const rate = async (score: WritingScore) => {
    if (save === "saving" || save === "saved") return;
    setRating(score);
    addPendingProgress(userId, { item: writingItemId(prompt.id), score, at: new Date().toISOString() });
    setSave("saving");
    const outcome = await flushPending(userId);
    setSave(outcome.ok ? "saved" : "failed");
    if (outcome.ok) router.refresh();
  };

  const restart = () => {
    setText(null);
    setBlanks(null);
    setStartedAt(null);
    setDone(null);
    setRating(null);
    setSave("idle");
  };

  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean/writing">TOPIK II 寫作</BackLink>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="kr-heading text-2xl sm:text-3xl">
            {prompt.type} {type.name}
          </h1>
          <span className="chip tabular-nums">
            {position.no} / {position.total}
          </span>
          <InfoTip label="題目的來源">{note}</InfoTip>
        </div>
      </div>
      {done ? (
        <>
          <p role="status" className="kr-heading text-xl">
            交卷了
          </p>
          {prompt.type === 53 || prompt.type === 54 ? <TextResult prompt={prompt} text={done.text} count={done.count} usedMs={done.usedMs} /> : <FillResult prompt={prompt} blanks={done.blanks} />}
          <section aria-label="自評" className="card stack">
            <SelfRating value={rating} save={save} onRate={(score) => void rate(score)} />
            <div className="button-row">
              {nextHref && (
                <Link href={nextHref} className="btn-primary">
                  下一題
                </Link>
              )}
              <button type="button" className="btn-secondary" onClick={restart}>
                重寫這一題
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          {!fill && (
            <CountBar type={prompt.type} count={count}>
              <PracticeTimer startedAt={startedAt} minutes={type.minutes} />
              <button type="button" className="btn-primary kr-wr-submit" onClick={submit}>
                交卷
              </button>
            </CountBar>
          )}
          <div className="kr-wr-desk">
            <section aria-label="題目" className="card stack kr-wr-q">
              <PromptAsk prompt={prompt} />
              {prompt.type === 53 ? <ChartFigure prompt={prompt} /> : prompt.type === 54 ? <EssayBox prompt={prompt} /> : <FillPassage prompt={prompt} />}
              {!fill && (
                <details className="disclosure">
                  <summary>題目的中文</summary>
                  <p>{prompt.type === 53 || prompt.type === 54 ? prompt.zh : ""}</p>
                </details>
              )}
            </section>
            <section aria-labelledby="kr-wr-answer-title" className="card stack kr-wr-a">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 id="kr-wr-answer-title" className="kr-heading text-lg">
                    答案
                  </h2>
                  <InfoTip label="答案存在哪裡">寫的字存在這台裝置 交卷前離開也不會不見</InfoTip>
                </div>
                {fill && <PracticeTimer startedAt={startedAt} minutes={type.minutes} />}
              </div>
              {fill ? (
                <>
                  {(["㉠", "㉡"] as const).map((mark) => (
                    <label key={mark} className="kr-wr-blank-label">
                      <span className="kr-wr-mark">{mark}</span>
                      <span className="font-semibold">{mark === "㉠" ? "第一個空格" : "第二個空格"}</span>
                      <input className="input" lang="ko" value={shownBlanks[mark]} onChange={(event) => changeBlank(mark, event.target.value)} autoComplete="off" spellCheck={false} />
                    </label>
                  ))}
                  <div className="button-row">
                    <button type="button" className="btn-primary" onClick={submit}>
                      交卷
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <textarea className="input kr-wr-textarea" lang="ko" aria-label="答案" rows={prompt.type === 54 ? 16 : 9} value={shownText} onChange={(event) => changeText(event.target.value)} spellCheck={false} />
                  <SheetPreview text={shownText} type={prompt.type} />
                </>
              )}
            </section>
            <WritingTips type={prompt.type} />
          </div>
        </>
      )}
    </div>
  );
}

/** 手機上原稿紙比答案長很多 一開始收起來 寬螢幕放在答案旁邊一開始就打開 */
const NARROW = "(max-width: 51.99rem)";

function SheetPreview({ text, type }: { text: string; type: WritingPrompt["type"] }) {
  const narrow = useClientValue(() => window.matchMedia(NARROW).matches, false);
  const [choice, setChoice] = useState<boolean | null>(null);
  return (
    <details className="disclosure kr-wr-preview" open={choice ?? !narrow} onToggle={(event) => setChoice(event.currentTarget.open)}>
      <summary>原稿紙預覽</summary>
      <div className="stack gap-3">
        <SheetLegend type={type} />
        <ManuscriptSheet text={text} type={type} />
      </div>
    </details>
  );
}

/** 練習時照建議的時間倒數 超過了也不交卷 只寫超過多久 */
function PracticeTimer({ startedAt, minutes }: { startedAt: number | null; minutes: number }) {
  const now = useClockStep(1000);
  const left = minutes * 60_000 - (startedAt === null || now === null ? 0 : now - startedAt);
  return (
    <p className="kr-wr-timer" data-over={left < 0 ? "" : undefined}>
      <Icon name="timer" className="size-4" />
      <span className="max-sm:sr-only">{left < 0 ? "超過建議時間" : "建議時間剩下"}</span>
      <b role="timer">{formatClock(Math.abs(left))}</b>
    </p>
  );
}

/** 寫法提示 每一型都一樣 不提示這一題的答案 */
function WritingTips({ type }: { type: WritingPrompt["type"] }) {
  const tips = WRITING_TIPS[type];
  return (
    <section aria-labelledby="kr-wr-tips" className="card stack kr-wr-tips">
      <h2 id="kr-wr-tips" className="kr-heading text-lg">
        寫法
      </h2>
      <dl className="kr-wr-dl">
        {tips.steps.map(([title, body]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{body}</dd>
          </div>
        ))}
      </dl>
      <div className="kr-wr-group">
        <h3>常用的說法</h3>
        <ul className="kr-wr-exprs">
          {tips.expressions.map((expression) => (
            <li key={expression}>
              <b className="kr-wr-ko" lang="ko">
                {expression}
              </b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
