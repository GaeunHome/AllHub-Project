import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { COURSE_STAGES } from "../../lib/lessons";
import { SHADOW_SETS } from "../../lib/shadowing";
import { levelProgress, VOCAB_TOTAL } from "../../lib/vocab-index";
import { cachedGrammarCards, cachedLearnedIds, cachedProgress, cachedSummary, cachedTopikProgress } from "../../service/cached";
import { latestAttempt } from "../../service/topik-results";
import { CourseMap } from "../components/home/course-map";
import { HangulCard, ShadowCard, TopikCard, VocabCard, WritingCard } from "../components/home/entry-cards";
import { KoreanBanner } from "../components/home/korean-banner";
import { StreakCard, TodayCard } from "../components/home/today-cards";
import { courseView, shadowView, todayView } from "../korean-view";
import { latestWriting } from "../writing-view";

/** web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來 */
export function KoreanPage({ info }: { info: ModuleInfo }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <KoreanBanner title={info.name} />
        <CardErrorBoundary>
          <Suspense fallback={<KoreanSkeleton />}>
            <KoreanOverview />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function KoreanOverview() {
  const user = await requireModule("korean");
  const [summary, progress, learned, topik, grammar] = await Promise.all([cachedSummary(user.id), cachedProgress(user.id), cachedLearnedIds(user.id), cachedTopikProgress(user.id), cachedGrammarCards(user.id)]);
  const now = new Date();
  const view = todayView(summary, VOCAB_TOTAL, now, grammar);
  const course = courseView(COURSE_STAGES, progress);
  const shadow = shadowView(SHADOW_SETS, progress, now);
  return (
    <div className="kr-columns">
      <div className="page-stack gap-6">
        <TodayCard view={view} userId={user.id} />
        {/* 手機單欄時連續天數排在今日複習下面 */}
        <div className="lg:hidden">
          <StreakCard id="kr-streak-narrow" view={view} />
        </div>
        <CourseMap stages={course.stages} />
      </div>
      <div className="page-stack gap-6">
        <div className="max-lg:hidden">
          <StreakCard id="kr-streak-wide" view={view} />
        </div>
        <HangulCard />
        <ShadowCard view={shadow} />
        <TopikCard latest={latestAttempt(topik)} />
        <WritingCard latest={latestWriting(progress)} />
        <VocabCard view={view} levels={levelProgress(learned)} />
      </div>
    </div>
  );
}

function KoreanSkeleton() {
  return (
    <LoadingState label="載入學習進度…" className="kr-columns">
      <div className="page-stack gap-6">
        <Skeleton className="h-52 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
      <div className="page-stack gap-6">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
