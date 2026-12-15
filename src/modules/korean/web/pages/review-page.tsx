import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { VOCAB_TOTAL } from "../../lib/vocab-index";
import { cachedDueCards, cachedLearnedIds, cachedSummary } from "../../service/cached";
import { ReviewSession } from "../components/words/review-session";
import { todayView } from "../korean-view";
import { reviewMode, reviewPlan } from "../review-plan";

/** ?mode=new 只學新單字 ?mode=extra 今天的量做完後再學幾個 */
export function KoreanReviewPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <h1 className="sr-only">單字複習</h1>
        <CardErrorBoundary>
          <Suspense fallback={<SessionSkeleton />}>
            <Session searchParams={searchParams} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function Session({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("korean");
  const mode = reviewMode((await searchParams).mode);
  const view = todayView(await cachedSummary(user.id), VOCAB_TOTAL, new Date());
  const [due, learned] = await Promise.all([cachedDueCards(user.id, view.today), cachedLearnedIds(user.id)]);
  const plan = reviewPlan({ mode, due, learned, freshLeft: view.fresh });
  return <ReviewSession userId={user.id} plan={plan} />;
}

function SessionSkeleton() {
  return (
    <LoadingState label="載入字卡…" className="kr-review">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-80 w-full rounded-[1.25rem]" />
    </LoadingState>
  );
}
