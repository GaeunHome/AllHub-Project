import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { mockPairFor, newMockSeed, parseMockSeed, reviewedAllPrompts, writingNote } from "../../lib/writing";
import { WritingMock } from "../components/writing/writing-mock";

const MOCK_PATH = "/korean/writing/mock";

/** 53 與 54 各一題 用網址上的種子挑 重新整理或回來繼續時是同一份 */
export function KoreanWritingMockPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<MockSkeleton />}>
            <MockBody searchParams={searchParams} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function MockBody({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("korean");
  const params = await searchParams;
  const seed = parseMockSeed(params.seed);
  if (seed === null) redirect(`${MOCK_PATH}?seed=${newMockSeed()}`);
  const pair = mockPairFor(seed, params);
  if (!pair) notFound();
  return <WritingMock key={`${seed}-${pair.chart.id}-${pair.essay.id}`} userId={user.id} seed={seed} chart={pair.chart} essay={pair.essay} retakeHref={MOCK_PATH} note={writingNote(reviewedAllPrompts([pair.chart, pair.essay]))} />;
}

function MockSkeleton() {
  return (
    <LoadingState label="載入模擬寫作…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </LoadingState>
  );
}
