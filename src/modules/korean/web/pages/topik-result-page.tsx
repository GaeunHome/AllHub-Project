import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { formatTaipeiDateTime } from "@/core/time";
import { BackLink } from "@/core/ui/back-link";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { EmptyState } from "@/core/ui/empty-state";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { cachedTopikProgress } from "../../service/cached";
import { TopikResult } from "../components/topik/topik-result";
import { latestAttempt } from "../../service/topik-results";

type ResultPageProps = { info: ModuleInfo; params: Promise<{ paper: string }> };

/** 這一份最近一次交卷的成績 從帳號讀 換一台裝置也看得到 */
export function KoreanTopikResultPage({ info, params }: ResultPageProps) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<ResultSkeleton />}>
            <ResultBody params={params} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function ResultBody({ params }: { params: Promise<{ paper: string }> }) {
  const user = await requireModule("korean");
  const paper = (await params).paper;
  const rows = await cachedTopikProgress(user.id);
  const latest = latestAttempt(rows, paper);
  if (!latest) {
    return (
      <div className="page-stack gap-6">
        <div>
          <BackLink href="/korean/topik">TOPIK I 練習</BackLink>
        </div>
        <EmptyState icon="graduation-cap" title="還沒有這一份的成績" hint="交卷後成績會存在帳號裡，換一台裝置也看得到。" action={<Link href="/korean/topik" className="btn-primary">回到 TOPIK I 練習</Link>} />
      </div>
    );
  }
  const { record } = latest;
  return (
    <TopikResult
      title={latest.title}
      when={formatTaipeiDateTime(new Date(latest.at))}
      items={latest.items}
      chosen={latest.chosen}
      best={{ total: record.best.total, level: record.best.level, attempts: record.attempts }}
      retakeHref={`/korean/topik/mock/${latest.paper}`}
    />
  );
}

function ResultSkeleton() {
  return (
    <LoadingState label="載入成績…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="kr-lesson">
        <Skeleton className="h-72 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
