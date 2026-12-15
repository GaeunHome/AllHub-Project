import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { findWritingPrompt, promptsOfType, reviewedAllPrompts, writingNote } from "../../lib/writing";
import { findWritingType } from "../../lib/writing-rules";
import { cachedProgress } from "../../service/cached";
import { WritingPractice } from "../components/writing/writing-practice";
import { nextPrompt, practicePrompt, writingRecords } from "../writing-view";

type PracticePageProps = { info: ModuleInfo; params: Promise<{ type: string }>; searchParams: SearchParams };

/** 一個題型一次一題 ?id= 指定哪一題 沒指定時導到還沒寫過的那一題的網址 */
export function KoreanWritingPracticePage({ info, params, searchParams }: PracticePageProps) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<PracticeSkeleton />}>
            <PracticeBody params={params} searchParams={searchParams} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function PracticeBody({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: SearchParams }) {
  const user = await requireModule("korean");
  const type = findWritingType((await params).type);
  if (!type) notFound();
  const ids = promptsOfType(type.type).map((prompt) => prompt.id);
  if (ids.length === 0) notFound();
  const target = practicePrompt(ids, (await searchParams).id, writingRecords(await cachedProgress(user.id)));
  if (!target) notFound();
  if (target.redirect) redirect(`/korean/writing/practice/${type.type}?id=${target.id}`);
  const prompt = findWritingPrompt(target.id);
  if (!prompt) notFound();
  const next = nextPrompt(ids, prompt.id);
  return (
    <WritingPractice
      key={prompt.id}
      userId={user.id}
      prompt={prompt}
      position={{ no: ids.indexOf(prompt.id) + 1, total: ids.length }}
      nextHref={next && `/korean/writing/practice/${type.type}?id=${next}`}
      note={writingNote(reviewedAllPrompts([prompt]))}
    />
  );
}

function PracticeSkeleton() {
  return (
    <LoadingState label="載入題目…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="kr-wr-desk">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
