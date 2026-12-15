"use client";

import { useId } from "react";
import { BackLink } from "@/core/ui/back-link";
import { InfoTip } from "@/core/ui/info-tip";
import type { Lesson, QuizQuestion } from "../../../lib/lesson-rules";
import { useKoreanVoice } from "../../speech";
import { Examples, LessonTableView, RuleDemoRow, Sentences } from "./lesson-content";
import { Practice } from "./lesson-practice";
import { useSay } from "../speak-button";

type LessonPlayerProps = {
  userId: string;
  lesson: Omit<Lesson, "quiz" | "review">;
  questions: QuizQuestion[];
  /** 這一課之前的最高分 沒上過是 null */
  best: number | null;
  /** 標題旁 i 圓圈的說明 */
  note: string;
};

/** 說明在左邊 練習在右邊 手機上說明在上面 */
export function LessonPlayer({ userId, lesson, questions, best, note }: LessonPlayerProps) {
  const say = useSay(useKoreanVoice());
  const headingId = useId();
  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean">韓文學習</BackLink>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="kr-heading text-2xl sm:text-3xl">
            {lesson.ko && (
              <span lang="ko" className="kr-display">
                {lesson.ko}{" "}
              </span>
            )}
            {lesson.title}
          </h1>
          <InfoTip label="這一課的內容">{note}</InfoTip>
          {best !== null && <span className="chip chip-brand tabular-nums">最高 {best} 分</span>}
        </div>
      </div>
      <div className="kr-lesson">
        <div className="page-stack gap-6">
          <section aria-labelledby={headingId} className="card stack">
            <h2 id={headingId} className="kr-heading text-lg">
              {lesson.heading}
            </h2>
            {lesson.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {lesson.demo && <RuleDemoRow demo={lesson.demo} />}
            {lesson.table && <LessonTableView table={lesson.table} say={say} />}
          </section>
          {lesson.examples && <Examples examples={lesson.examples} say={say} />}
          {lesson.sentences && <Sentences sentences={lesson.sentences} say={say} />}
        </div>
        <Practice key={questions.map((question) => question.key + question.answer).join()} userId={userId} lessonId={lesson.id} grammar={lesson.stage >= 3} questions={questions} best={best} say={say} />
      </div>
    </div>
  );
}
