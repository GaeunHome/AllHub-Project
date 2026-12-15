import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { groupDigits } from "@/core/number";
import { BackLink } from "@/core/ui/back-link";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { InfoTip } from "@/core/ui/info-tip";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { taipeiDateKey } from "@/core/time";
import { LEVEL_LABELS } from "../../lib/vocab";
import { levelFiles, levelOfCard, levelProgress, VOCAB_LEVELS, vocabLevelOf } from "../../lib/vocab-index";
import { cachedWordCards } from "../../service/cached";
import { WordLibrary } from "../components/words/word-library";

/** ?level=b 是中級 B c 是高級 C 只把那一級的檔與進度交給瀏覽器 */
export function KoreanWordsPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <CardErrorBoundary>
          <Suspense fallback={<WordsSkeleton />}>
            <WordsBody searchParams={searchParams} />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function WordsBody({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("korean");
  const level = vocabLevelOf((await searchParams).level);
  const cards = await cachedWordCards(user.id);
  const levels = levelProgress(cards.map((card) => card.card));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="stack gap-2">
          <div>
            <BackLink href="/korean">韓文學習</BackLink>
          </div>
          <h1 className="kr-heading flex items-center gap-2 text-2xl sm:text-3xl">
            單字庫
            <InfoTip label="已經會了是什麼">標了已經會了的不再排進複習與新單字 再按一次取消</InfoTip>
          </h1>
        </div>
        <ul className="kr-lib-levels" aria-label="每一級學了幾個">
          {levels.map((row) => (
            <li key={row.level} className="tabular-nums">
              {LEVEL_LABELS[row.level]} {groupDigits(row.learned)} / {groupDigits(row.total)}
            </li>
          ))}
        </ul>
      </div>
      <WordLibrary level={level} levels={VOCAB_LEVELS} files={levelFiles(level)} cards={cards.filter((card) => levelOfCard(card.card) === level)} today={taipeiDateKey(new Date())} />
    </>
  );
}

function WordsSkeleton() {
  return (
    <LoadingState label="載入單字庫…" className="page-stack">
      <Skeleton className="h-16 w-64" />
      <Skeleton className="h-[32rem] w-full rounded-2xl" />
    </LoadingState>
  );
}
