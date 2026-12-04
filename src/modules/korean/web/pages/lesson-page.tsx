import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { buildQuestions, lessonItemId, type Lesson } from "../../lib/lesson-rules";
import { findLesson } from "../../lib/lessons";
import { cachedProgress } from "../../service/cached";
import { LessonPlayer } from "../components/lesson-player";

type LessonPageProps = { info: ModuleInfo; params: Promise<{ id: string }> };

/** 標題旁 i 圓圈 盲審只看題目與選項 有紀錄才寫題目經另一個 AI 盲審 */
function lessonNote(lesson: Lesson): string {
  const reviewed = lesson.review?.length ? " 題目經另一個 AI 盲審" : "";
  return lesson.stage === 2 ? `說明與題目由 AI 撰寫${reviewed} 念法照韓國語基礎辭典 有錯請回報站長` : `說明與題目由 AI 撰寫${reviewed} 有錯請回報站長`;
}

/** 字母課與發音規則課共用 題目在伺服器產生好 交給畫面 */
export function KoreanLessonPage({ info, params }: LessonPageProps) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<LessonSkeleton />}>
            <LessonBody params={params} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function LessonBody({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireModule("korean");
  const lesson = findLesson((await params).id);
  if (!lesson) notFound();
  const progress = await cachedProgress(user.id);
  const best = progress.find((row) => row.item === lessonItemId(lesson.id))?.bestScore ?? null;
  // 題目另外產生 答案不跟著說明送到畫面
  const shown = { id: lesson.id, stage: lesson.stage, title: lesson.title, ko: lesson.ko, heading: lesson.heading, body: lesson.body, table: lesson.table, demo: lesson.demo, examples: lesson.examples };
  return <LessonPlayer userId={user.id} lesson={shown} questions={buildQuestions(lesson.quiz)} best={best} note={lessonNote(lesson)} />;
}

function LessonSkeleton() {
  return (
    <LoadingState label="載入這一課…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="kr-lesson">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
