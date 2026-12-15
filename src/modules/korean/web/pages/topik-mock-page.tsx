import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { findPaper, miniItems, miniQuestionIds, newMiniSeed, paperItems, parseMiniSeed, reviewedAll, topikNote } from "../../lib/topik";
import { MINI_EXAM, MINI_PAPER_ID } from "../../lib/topik-rules";
import { TopikMock, type MockPaperView } from "../components/topik/topik-mock";
import { MINI_TITLE } from "../../service/topik-results";

type MockPageProps = { info: ModuleInfo; params: Promise<{ paper: string }>; searchParams: SearchParams };

/** 考卷照組卷的順序出 迷你模擬考用網址上的種子抽 重新整理或回來繼續時是同一份 */
export function KoreanTopikMockPage({ info, params, searchParams }: MockPageProps) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<MockSkeleton />}>
            <MockBody params={params} searchParams={searchParams} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function MockBody({ params, searchParams }: { params: Promise<{ paper: string }>; searchParams: SearchParams }) {
  const user = await requireModule("korean");
  const id = (await params).paper;
  let view: MockPaperView;
  if (id === MINI_PAPER_ID) {
    const seed = parseMiniSeed((await searchParams).seed);
    if (seed === null) redirect(`/korean/topik/mock/${MINI_PAPER_ID}?seed=${newMiniSeed()}`);
    const ids = miniQuestionIds(seed);
    if (!ids) notFound();
    const items = miniItems(ids);
    view = { id, title: MINI_TITLE, minutes: MINI_EXAM.minutes, seed, href: `/korean/topik/mock/${MINI_PAPER_ID}?seed=${seed}`, items, note: topikNote(reviewedAll(items)) };
  } else {
    const paper = findPaper(id);
    if (!paper) notFound();
    const items = paperItems(paper);
    view = { id, title: paper.title, minutes: paper.minutes, seed: null, href: `/korean/topik/mock/${paper.id}`, items, note: topikNote(reviewedAll(items)) };
  }
  return <TopikMock key={view.href} userId={user.id} paper={view} />;
}

function MockSkeleton() {
  return (
    <LoadingState label="載入考卷…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </LoadingState>
  );
}
