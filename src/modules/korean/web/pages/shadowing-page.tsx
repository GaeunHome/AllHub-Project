import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { taipeiDateKey } from "@/core/time";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { sourceNote } from "../../lib/lesson-rules";
import { SHADOW_SETS, findShadowSet } from "../../lib/shadowing";
import { todaysShadowSet, type ShadowSet } from "../../lib/shadowing-rules";
import { cachedProgress } from "../../service/cached";
import { ShadowPlayer } from "../components/shadowing/shadow-player";

// 沒帶 ?set= 是今天的那一組 帶了就練那一組 不認得的組也回到今天的

/** 標題旁 i 圓圈 有盲審紀錄才寫 */
const shadowNote = (set: ShadowSet) => `句子大多來自文法課例句 念法由 AI 照標準發音法寫${set.review?.length ? " 經另一個 AI 盲審" : ""} 有錯請回報站長`;

export function KoreanShadowingPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<ShadowSkeleton />}>
            <ShadowBody searchParams={searchParams} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function ShadowBody({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("korean");
  const asked = (await searchParams).set;
  const progress = await cachedProgress(user.id);
  const today = todaysShadowSet(
    SHADOW_SETS.map((set) => set.id),
    progress,
    taipeiDateKey(new Date()),
  );
  const set = findShadowSet(typeof asked === "string" ? asked : undefined) ?? findShadowSet(today ?? undefined);
  if (!set) notFound();
  const index = SHADOW_SETS.indexOf(set);
  const next = SHADOW_SETS[index + 1];
  return (
    <ShadowPlayer
      // 換組時整個重來
      key={set.id}
      userId={user.id}
      set={{ id: set.id, no: index + 1, title: set.title, sentences: set.sentences.map((sentence) => ({ ko: sentence.ko, pron: sentence.pron, alt: sentence.alt, note: sentence.note, zh: sentence.zh, source: sourceNote(sentence) })) }}
      next={next ? { id: next.id, no: index + 2, title: next.title } : null}
      note={shadowNote(set)}
    />
  );
}

function ShadowSkeleton() {
  return (
    <LoadingState label="載入跟讀…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="kr-shadow">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
