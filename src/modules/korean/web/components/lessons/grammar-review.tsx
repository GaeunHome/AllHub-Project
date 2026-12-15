"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { daysBetweenKeys, taipeiDateKey } from "@/core/time";
import { Icon } from "@/core/ui/icon";
import type { GrammarCard } from "../../../lib/grammar-review";
import { answerPractice, isCorrect, isRetry, startPractice, type QuizQuestion } from "../../../lib/lesson-rules";
import { grammarRating, nextGrammarCard, type GrammarRating } from "../../../lib/srs";
import { addPending, flushPending } from "../../pending-answers";
import { useKoreanVoice } from "../../speech";
import { FillSentence, KIND_LABELS, OrderBoard, QuizFeedback, QuizOptions } from "./quiz-parts";
import { useSay } from "../speak-button";

/** 今天要複習的一課 題目在伺服器抽好 card 是這張卡現在的狀態 用來算下次什麼時候複習 */
export type GrammarRound = { card: GrammarCard; lesson: { id: string; ko: string; title: string }; questions: QuizQuestion[] };

type LessonResult = { right: number; total: number; rating: GrammarRating; nextDue: string };

const RATING_LABELS: Record<GrammarRating, string> = { 1: "忘記", 2: "困難", 3: "記得" };
const RATING_CHIPS: Record<GrammarRating, string> = { 1: "chip chip-danger", 2: "chip chip-warning", 3: "chip chip-success" };

function nextReview(nextDue: string, now: Date): string {
  const days = daysBetweenKeys(taipeiDateKey(now), taipeiDateKey(new Date(nextDue)));
  return days <= 1 ? "明天" : `${days} 天後`;
}

type SaveState = "idle" | "saving" | "saved" | "failed";

/**
 * 一課考完再換下一課 第一次答錯的排到那一課的最後再出一次
 * 照第一次答對幾題自動評分 每考完一課存在這台裝置並送出 送不出去下次打開韓文學習時再送
 */
export function GrammarReview({ userId, rounds }: { userId: string; rounds: GrammarRound[] }) {
  const router = useRouter();
  const say = useSay(useKoreanVoice());
  const headingId = useId();
  const [current, setCurrent] = useState(0);
  const [practice, setPractice] = useState(() => startPractice(rounds[0]?.questions.length ?? 0));
  const [chosen, setChosen] = useState<string | null>(null);
  const [results, setResults] = useState<LessonResult[]>([]);
  const [saving, setSaving] = useState<SaveState>("idle");

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flushPending(userId, { keepalive: true });
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [userId]);

  const round = rounds[current];
  const index = practice.queue[0];
  const question = round && index !== undefined ? round.questions[index] : null;

  const finishLesson = (firstTry: (boolean | null)[]) => {
    const right = firstTry.filter((value) => value === true).length;
    const rating = grammarRating(right, firstTry.length);
    const now = new Date();
    const { card } = round;
    const next = nextGrammarCard({ ...card, dueAt: new Date(card.dueAt) }, rating, now);
    addPending(userId, { card: card.card, rating, at: now.toISOString() });
    setResults((done) => [...done, { right, total: firstTry.length, rating, nextDue: next.dueAt.toISOString() }]);
    const upcoming = rounds[current + 1];
    if (upcoming) {
      setCurrent(current + 1);
      setPractice(startPractice(upcoming.questions.length));
      void flushPending(userId);
      return;
    }
    setCurrent(rounds.length);
    setSaving("saving");
    void flushPending(userId).then((outcome) => {
      setSaving(outcome.ok ? "saved" : "failed");
      if (outcome.ok) router.refresh();
    });
  };

  const next = () => {
    if (!question || chosen === null) return;
    const after = answerPractice(practice, isCorrect(question, chosen));
    setChosen(null);
    if (after.queue.length > 0) setPractice(after);
    else finishLesson(after.firstTry);
  };

  if (!round || !question) {
    const now = new Date();
    return (
      <section aria-labelledby={headingId} className="card stack kr-grammar-done">
        <h2 id={headingId} className="kr-heading text-lg">
          今天的文法複習做完了
        </h2>
        <ul className="kr-grammar-rows">
          {results.map((result, i) => {
            const { lesson } = rounds[i];
            return (
              <li key={lesson.id} className="kr-grammar-row">
                <LessonName ko={lesson.ko} title={lesson.title} />
                <span className="flex items-center gap-2 font-semibold tabular-nums">
                  {result.right} / {result.total}
                  <span className={RATING_CHIPS[result.rating]}>{RATING_LABELS[result.rating]}</span>
                </span>
                <span className="kr-grammar-next">
                  <span>下次：{nextReview(result.nextDue, now)}</span>
                  {result.rating === 1 && (
                    <Link href={`/korean/lessons/${lesson.id}`} className="link">
                      重看這一課
                    </Link>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <p role="status">{saving === "saving" ? "存檔中…" : saving === "failed" ? "還沒存檔，下次打開韓文學習時會再送一次" : saving === "saved" ? "已存檔" : ""}</p>
        <div className="button-row">
          <Link href="/korean" className="btn-secondary">
            回到學習首頁
          </Link>
          <Link href="/korean/review" className="btn-primary">
            開始複習單字
          </Link>
        </div>
      </section>
    );
  }

  const total = rounds.reduce((sum, item) => sum + item.questions.length, 0);
  const before = rounds.slice(0, current).reduce((sum, item) => sum + item.questions.length, 0);
  const retry = isRetry(practice);
  const firstDone = practice.firstTry.filter((value) => value !== null).length;
  const retryTotal = practice.firstTry.filter((value) => value === false).length;
  const answered = chosen !== null;
  const right = answered && isCorrect(question, chosen);
  const shownAnswered = before + firstDone + (answered && !retry ? 1 : 0);

  return (
    <div className="kr-lesson">
      <section aria-labelledby={headingId} className="card stack">
        <div className="kr-steps" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} data-on={i < shownAnswered ? "" : undefined} />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={headingId} className="kr-heading text-lg tabular-nums">
            {retry ? `再練一次 ${retryTotal - practice.queue.length + 1} / ${retryTotal}` : `第 ${before + firstDone + 1} 題（共 ${total} 題）`}
          </h2>
          <span className="chip">{KIND_LABELS[question.kind]}</span>
        </div>
        <p className="kr-grammar-tag">
          <LessonName ko={round.lesson.ko} title={round.lesson.title} />
        </p>
        {question.kind === "choice" && <p className="font-semibold">{question.prompt}</p>}
        {question.kind === "fill" && <FillSentence question={question} chosen={chosen} />}
        {question.kind === "order" && <p className="font-semibold">把詞塊排成這句話：{question.zh}</p>}
        {question.kind === "order" ? <OrderBoard key={question.key + practice.queue.length} question={question} chosen={chosen} onCheck={setChosen} /> : <QuizOptions question={question} chosen={chosen} onChoose={setChosen} />}
        <QuizFeedback question={question} chosen={chosen} retry={retry} />
        {answered && (
          <div className="button-row">
            <button type="button" className="btn-secondary" onClick={() => say(question.say)}>
              <Icon name="volume-2" className="size-4" />
              念念看
            </button>
            <button type="button" className="btn-primary" onClick={next}>
              {practice.queue.length === 1 && (right || retry) ? (current + 1 < rounds.length ? "下一課" : "看結果") : "下一題"}
            </button>
          </div>
        )}
      </section>
      <aside aria-label="今天複習的課" className="card stack">
        <h2 className="kr-heading text-lg">今天複習的課</h2>
        <ul className="kr-grammar-rows">
          {rounds.map((item, i) => (
            <li key={item.lesson.id} className="kr-grammar-row">
              <LessonName ko={item.lesson.ko} title={item.lesson.title} />
              <span className="font-semibold">{i < results.length ? <span className={RATING_CHIPS[results[i].rating]}>{RATING_LABELS[results[i].rating]}</span> : i === current ? "進行中" : "還沒開始"}</span>
            </li>
          ))}
        </ul>
        <p>一課 3 題，考完一課再換下一課。</p>
      </aside>
    </div>
  );
}

function LessonName({ ko, title }: { ko: string; title: string }) {
  return (
    <span className="kr-grammar-name">
      <span lang="ko" className="kr-display">
        {ko}
      </span>
      {title}
    </span>
  );
}
