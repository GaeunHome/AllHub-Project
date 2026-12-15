import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { practiceItems, reviewedAll, topikNote } from "../../lib/topik";
import { findTopikType, typeItemId } from "../../lib/topik-rules";
import { cachedTopikProgress } from "../../service/cached";
import { TopikPractice } from "../components/topik/topik-practice";

type PracticePageProps = { info: ModuleInfo; params: Promise<{ type: string }> };

/** 一個題型一輪 題目在伺服器抽好交給畫面 */
export function KoreanTopikPracticePage({ info, params }: PracticePageProps) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<PracticeSkeleton />}>
            <PracticeBody params={params} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function PracticeBody({ params }: { params: Promise<{ type: string }> }) {
  const user = await requireModule("korean");
  const type = findTopikType((await params).type);
  if (!type) notFound();
  const items = practiceItems(type.id);
  if (items.length === 0) notFound();
  const rows = await cachedTopikProgress(user.id);
  const last = rows.find((row) => row.item === typeItemId(type.id))?.bestScore ?? null;
  return <TopikPractice userId={user.id} type={{ id: type.id, section: type.section, from: type.from, to: type.to, tip: type.tip }} items={items} last={last} note={topikNote(reviewedAll(items))} />;
}

function PracticeSkeleton() {
  return (
    <LoadingState label="載入題目…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="kr-lesson">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
