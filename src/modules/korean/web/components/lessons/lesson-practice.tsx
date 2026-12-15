"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Icon } from "@/core/ui/icon";
import { answerPractice, isCorrect, isPassed, isRetry, lessonItemId, practiceScore, startPractice, type QuizQuestion } from "../../../lib/lesson-rules";
import { addPendingProgress, flushPending } from "../../pending-answers";
import { SPEECH_RATES, type SpeechRateId } from "../../speech";
import type { Say } from "./lesson-content";
import { FillSentence, KIND_LABELS, OrderBoard, QuizFeedback, QuizOptions } from "./quiz-parts";

type SaveState = "idle" | "saving" | "saved" | "failed";

/** 第一次答錯的題目排到最後再出一次 分數只看第一次 做完存在這台裝置再送出 */
export function Practice({ userId, lessonId, grammar, questions, best, say }: { userId: string; lessonId: string; grammar: boolean; questions: QuizQuestion[]; best: number | null; say: Say }) {
  const router = useRouter();
  const headingId = useId();
  const [practice, setPractice] = useState(() => startPractice(questions.length));
  const [chosen, setChosen] = useState<string | null>(null);
  const [rate, setRate] = useState<SpeechRateId>("normal");
  const [saving, setSaving] = useState<SaveState>("idle");
  const speed = SPEECH_RATES.find((option) => option.id === rate)!.rate;
  const index = practice.queue[0];
  const question = index === undefined ? null : questions[index];

  const save = async (score: number) => {
    addPendingProgress(userId, { item: lessonItemId(lessonId), score, at: new Date().toISOString() });
    setSaving("saving");
    const outcome = await flushPending(userId);
    setSaving(outcome.ok ? "saved" : "failed");
    if (outcome.ok) router.refresh();
  };

  const next = () => {
    if (!question || chosen === null) return;
    const after = answerPractice(practice, isCorrect(question, chosen));
    setPractice(after);
    setChosen(null);
    const upcoming = after.queue[0] === undefined ? null : questions[after.queue[0]];
    // 按下一題是使用者的動作 瀏覽器才讓它出聲
    if (upcoming?.kind === "listen") say(upcoming.say, speed);
    if (!upcoming) void save(practiceScore(after));
  };

  const restart = () => {
    setPractice(startPractice(questions.length));
    setChosen(null);
    setSaving("idle");
  };

  if (!question) {
    const score = practiceScore(practice);
    return (
      <section aria-labelledby={headingId} className="card stack">
        <h2 id={headingId} className="kr-heading text-lg">
          練習完成
        </h2>
        <p className="kr-score">{score} 分</p>
        <p className="font-semibold">{isPassed(score) ? (grammar ? "完成了，這一課在課程地圖上打勾，之後會排進文法複習。" : "完成了，這一課在課程地圖上打勾。") : "80 分就算完成，再練一次吧。"}</p>
        {best !== null && <p>之前最高 {best} 分</p>}
        <p role="status">{saving === "saving" ? "存檔中…" : saving === "failed" ? "還沒存檔，下次打開韓文學習時會再送一次" : saving === "saved" ? "已存檔" : ""}</p>
        <div className="button-row">
          <button type="button" className="btn-secondary" onClick={restart}>
            再練一次
          </button>
          <Link href="/korean" className="btn-primary">
            回到韓文學習
          </Link>
        </div>
      </section>
    );
  }

  const retry = isRetry(practice);
  const firstDone = practice.firstTry.filter((value) => value !== null).length;
  const retryTotal = practice.firstTry.filter((value) => value === false).length;
  const answered = chosen !== null;
  const right = answered && isCorrect(question, chosen);
  const shownAnswered = firstDone + (answered && !retry ? 1 : 0);

  return (
    <section aria-labelledby={headingId} className="card stack">
      <div className="kr-steps" aria-hidden="true">
        {questions.map((item, i) => (
          <span key={item.key} data-on={i < shownAnswered ? "" : undefined} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="kr-heading text-lg tabular-nums">
          {retry ? `再練一次 ${retryTotal - practice.queue.length + 1} / ${retryTotal}` : `練習 ${firstDone + 1} / ${questions.length}`}
        </h2>
        <span className="chip">{KIND_LABELS[question.kind]}</span>
      </div>
      {question.kind === "choice" && <p className="font-semibold">{question.prompt}</p>}
      {question.kind === "fill" && <FillSentence question={question} chosen={chosen} />}
      {question.kind === "order" && <p className="font-semibold">把詞塊排成這句話：{question.zh}</p>}
      {question.kind === "listen" ? (
        <div className="kr-listen">
          <button type="button" className="kr-big-play" aria-label="聽一次" onClick={() => say(question.say, speed)}>
            <Icon name="volume-2" />
          </button>
          <div className="stack gap-2">
            <b>聽一聽，是哪一個？</b>
            <div role="group" aria-label="語速" className="segmented">
              {SPEECH_RATES.map((option) => (
                <button key={option.id} type="button" aria-pressed={option.id === rate} onClick={() => setRate(option.id)} className="segmented-option">
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : question.kind === "pron" ? (
        <div className="stack gap-1">
          <p lang="ko" className="kr-quiz-word">
            {question.ko}
          </p>
          <p className="font-semibold">{question.zh}。這個詞怎麼念？</p>
        </div>
      ) : null}
      {question.kind === "order" ? <OrderBoard key={question.key + practice.queue.length} question={question} chosen={chosen} onCheck={setChosen} /> : <QuizOptions question={question} chosen={chosen} onChoose={setChosen} />}
      <QuizFeedback question={question} chosen={chosen} retry={retry} />
      {answered && (
        <div className="button-row">
          {question.kind !== "listen" && (
            <button type="button" className="btn-secondary" onClick={() => say(question.say)}>
              <Icon name="volume-2" className="size-4" />
              念念看
            </button>
          )}
          <button type="button" className="btn-primary" onClick={next}>
            {practice.queue.length === 1 && (right || retry) ? "看結果" : "下一題"}
          </button>
        </div>
      )}
    </section>
  );
}
