import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { taipeiDateKey } from "@/core/time";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { EmptyState } from "@/core/ui/empty-state";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { grammarDueToday, lessonOfGrammarCard, pickGrammarItems } from "../../lib/grammar-review";
import { buildQuestions } from "../../lib/lesson-rules";
import { findGrammarLesson } from "../../lib/lessons";
import { cachedGrammarCards } from "../../service/cached";
import { GrammarReview, type GrammarRound } from "../components/lessons/grammar-review";

/** 今天到期的文法課 每天最多 5 課 題目在伺服器抽好再交給畫面 hydration 才對得上 */
export function KoreanGrammarReviewPage({ info }: { info: ModuleInfo }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <h1 className="sr-only">文法複習</h1>
        <CardErrorBoundary>
          <Suspense fallback={<RoundSkeleton />}>
            <Round />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function Round() {
  const user = await requireModule("korean");
  const cards = await cachedGrammarCards(user.id);
  const rounds = grammarDueToday(cards, taipeiDateKey(new Date())).flatMap((card): GrammarRound[] => {
    const lesson = findGrammarLesson(lessonOfGrammarCard(card.card) ?? "");
    if (!lesson || lesson.quiz.kind !== "grammar") return [];
    // 每一課的題目 key 加上課的 id 好幾課放在同一輪也不重複
    const questions = buildQuestions({ kind: "grammar", items: pickGrammarItems(lesson.quiz.items, card.reps) }).map((question) => ({ ...question, key: `${lesson.id}:${question.key}` }));
    return [{ card, lesson: { id: lesson.id, ko: lesson.ko ?? "", title: lesson.title }, questions }];
  });
  if (rounds.length > 0) return <GrammarReview userId={user.id} rounds={rounds} />;
  const action = (
    <Link href="/korean" className="btn-primary">
      回到學習首頁
    </Link>
  );
  return cards.length > 0 ? <EmptyState icon="check" title="今天的文法複習做完了" action={action} /> : <EmptyState icon="book-open" title="還沒有要複習的文法" hint="文法課及格後，隔天會排進文法複習。" action={action} />;
}

function RoundSkeleton() {
  return (
    <LoadingState label="載入文法複習…" className="kr-lesson">
      <Skeleton className="h-96 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </LoadingState>
  );
}
