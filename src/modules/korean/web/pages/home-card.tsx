import Link from "next/link";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { HomeCard } from "@/core/ui/home-card";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { VOCAB_TOTAL } from "../../lib/vocab-index";
import { cachedGrammarCards, cachedSummary } from "../../service/cached";
import { WeekDots } from "../components/home/week-dots";
import { todayView } from "../korean-view";

/** web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來 */
export function KoreanHomeCard({ info }: { info: ModuleInfo }) {
  return (
    <HomeCard info={info} title="韓文學習" art="/images/scenes/banner-korean.svg" skeleton={<KoreanCardSkeleton />}>
      <KoreanSnapshot />
    </HomeCard>
  );
}

async function KoreanSnapshot() {
  const user = await requireModule("korean");
  const [summary, grammar] = await Promise.all([cachedSummary(user.id), cachedGrammarCards(user.id)]);
  const view = todayView(summary, VOCAB_TOTAL, new Date(), grammar);
  return (
    <>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-5">
        {view.finished ? (
          <div className="flex flex-col gap-1.5">
            <span className="kr-done-mark">
              <Icon name="check" className="size-6" />
            </span>
            <span className="font-semibold text-ink">今天複習完了</span>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <span className="kr-big">
              {view.due}
              <small className="ml-1 text-base font-semibold">張</small>
            </span>
            <span className="font-semibold text-ink">今天要複習</span>
          </div>
        )}
        <ul className="flex flex-col gap-2 text-sm text-ink">
          <li className="flex items-center gap-2">
            <Icon name="flame" className="size-4 text-accent" />
            連續 <b className="tabular-nums">{view.streak}</b> 天
          </li>
          {view.finished ? (
            <>
              <li className="flex items-center gap-2">
                <Icon name="bookmark" className="size-4 text-accent" />
                明天要複習 <b className="tabular-nums">{view.tomorrowDue}</b> 張
              </li>
              {view.grammar.length > 0 && <GrammarLine count={view.grammar.length} />}
            </>
          ) : (
            <>
              <li className="flex items-center gap-2">
                <Icon name="bookmark" className="size-4 text-accent" />
                新單字 <b className="tabular-nums">{view.fresh}</b> 個
              </li>
              {view.grammar.length > 0 && <GrammarLine count={view.grammar.length} />}
              <li className="flex items-center gap-2">
                <Icon name="clock" className="size-4 text-accent" />
                大約 <b className="tabular-nums">{view.minutes}</b> 分鐘
              </li>
            </>
          )}
        </ul>
      </div>
      <WeekDots week={view.week} />
      <div className="button-row">
        {view.finished ? (
          <>
            {view.grammar.length > 0 && (
              <Link href="/korean/grammar-review" className="btn-primary btn-sm">
                複習文法
              </Link>
            )}
            {view.extraNew > 0 && (
              <Link href="/korean/review?mode=extra" className="btn-secondary btn-sm">
                再學 {view.extraNew} 個新單字
              </Link>
            )}
            <Link href="/korean/shadowing" className="btn-secondary btn-sm">
              <Icon name="message-circle" className="size-4" />
              今天的跟讀
            </Link>
          </>
        ) : (
          <>
            <Link href="/korean/review" className="btn-primary">
              開始複習
            </Link>
            <Link href="/korean/shadowing" className="btn-secondary">
              <Icon name="message-circle" className="size-4" />
              今天的跟讀
            </Link>
          </>
        )}
      </div>
    </>
  );
}

function GrammarLine({ count }: { count: number }) {
  return (
    <li className="flex items-center gap-2">
      <Icon name="book-open" className="size-4 text-accent" />
      文法 <b className="tabular-nums">{count}</b> 課
    </li>
  );
}

function KoreanCardSkeleton() {
  return (
    <LoadingState label="載入韓文學習…" className="stack">
      <div className="flex items-center gap-5">
        <Skeleton className="h-16 w-24" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-11 w-28" />
    </LoadingState>
  );
}
