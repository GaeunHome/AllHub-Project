import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { formatTaipeiMonthDay } from "@/core/time";
import { BackLink } from "@/core/ui/back-link";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { TOPIK_BANK, miniAvailable, newMiniSeed, paperItems, reviewedAll, topikNote } from "../../lib/topik";
import { FULL_EXAM, MINI_EXAM, SECTION_LABELS, TOPIK_TYPES, levelLabel, type TopikSection, type TopikType } from "../../lib/topik-rules";
import { cachedTopikProgress } from "../../service/cached";
import { TopikResume } from "../components/topik/topik-resume";
import { latestAttempt, listedPapers, paperRecords, typeRates, type LatestAttempt, type PaperRecord } from "../../service/topik-results";

/** 題目都有盲審紀錄時 i 圓圈才寫盲審 */
const homeNote = () => topikNote(reviewedAll(TOPIK_BANK.map((set) => ({ setId: set.id }))));

/** 及格線以上的答對率用綠色 */
const GOOD_RATE = 70;

export function KoreanTopikPage({ info }: { info: ModuleInfo }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack gap-6">
        <div className="stack gap-3">
          <div>
            <BackLink href="/korean">韓文學習</BackLink>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="kr-heading text-2xl sm:text-3xl">TOPIK I 練習</h1>
            <InfoTip label="題目的來源">{homeNote()}</InfoTip>
          </div>
        </div>
        <CardErrorBoundary>
          <Suspense fallback={<TopikSkeleton />}>
            <TopikOverview />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function TopikOverview() {
  const user = await requireModule("korean");
  const rows = await cachedTopikProgress(user.id);
  const records = paperRecords(rows);
  const latest = latestAttempt(rows);
  const rates = typeRates(rows);
  // 每次打開給一個新的種子 抽到的題目跟上一次不一樣
  const miniHref = `/korean/topik/mock/mini?seed=${newMiniSeed()}`;
  return (
    <div className="kr-topik-home">
      <MockCard userId={user.id} records={records} miniHref={miniAvailable() ? miniHref : null} />
      <LatestCard latest={latest} />
      <TypeCard section="listen" rates={rates} />
      <TypeCard section="read" rates={rates} />
    </div>
  );
}

function MockCard({ userId, records, miniHref }: { userId: string; records: Map<string, PaperRecord>; miniHref: string | null }) {
  const papers = listedPapers();
  const full = papers.some((paper) => paper.kind === "full");
  // 第一份還沒考過的是建議的那一份
  const suggested = papers.find((paper) => !records.has(paper.id)) ?? papers[0];
  return (
    <section aria-labelledby="kr-topik-mock" className="card stack kr-topik-mock">
      <h2 id="kr-topik-mock" className="kr-heading text-lg">
        模擬考
      </h2>
      <TopikResume userId={userId} />
      <div className="kr-topik-choices">
        <div className="kr-topik-choice">
          <b>完整模擬考</b>
          <p>
            聽力 {FULL_EXAM.listen} 題 40 分鐘，閱讀 {FULL_EXAM.read} 題 60 分鐘，跟正式考試一樣
          </p>
          {!full && <p>{papers.length === 0 ? "正式的考卷還在準備。" : "正式的考卷還在準備，先用示範卷走一遍流程。"}</p>}
          <ul className="kr-topik-papers">
            {papers.map((paper) => {
              const record = records.get(paper.id);
              const items = paperItems(paper);
              const listen = items.filter((item) => item.section === "listen").length;
              return (
                <li key={paper.id} className="kr-topik-paper">
                  <div className="min-w-0">
                    <b>{paper.title}</b>
                    <span>
                      {paper.kind === "full" ? `${paper.minutes} 分鐘` : `聽力 ${listen} 題、閱讀 ${items.length - listen} 題，${paper.minutes} 分鐘`}
                      {record && `，最高 ${record.best.total} 分`}
                    </span>
                  </div>
                  <Link href={`/korean/topik/mock/${paper.id}`} className={paper === suggested ? "btn-primary" : "btn-secondary"}>
                    開始{paper.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="kr-topik-choice">
          <b>迷你模擬考</b>
          <p>
            聽力 {MINI_EXAM.listen} 題、閱讀 {MINI_EXAM.read} 題，{MINI_EXAM.minutes} 分鐘，從題型練習的題庫抽，通勤時也考得完
          </p>
          {records.get("mini") && <p>最高 {records.get("mini")!.best.total} 分</p>}
          {miniHref ? (
            <Link href={miniHref} className="btn-secondary">
              開始迷你模擬考
            </Link>
          ) : (
            <p>題庫的題目還不夠抽一份。</p>
          )}
        </div>
      </div>
    </section>
  );
}

function LatestCard({ latest }: { latest: LatestAttempt | null }) {
  return (
    <section aria-labelledby="kr-topik-latest" className="card stack kr-topik-latest">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="kr-topik-latest" className="kr-heading text-lg">
          最近一次成績
        </h2>
        {latest && (
          <span className="chip tabular-nums">
            {formatTaipeiMonthDay(new Date(latest.at))} {latest.title}
          </span>
        )}
      </div>
      {latest ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="kr-topik-big">
              <b>{latest.score.total}</b>
              <span>/ 200</span>
            </p>
            <span className="kr-topik-stamp">{levelLabel(latest.score.level)}</span>
          </div>
          <div className="kr-topik-cells">
            <div className="kr-today-cell">
              <b>{latest.score.listen}</b>
              <span>聽力 / 100</span>
            </div>
            <div className="kr-today-cell">
              <b>{latest.score.read}</b>
              <span>閱讀 / 100</span>
            </div>
          </div>
          {latest.record.attempts > 1 && (
            <p className="text-ink">
              這一份考了 {latest.record.attempts} 次，最高 {latest.record.best.total} 分
            </p>
          )}
          <div className="button-row">
            <Link href={`/korean/topik/result/${latest.paper}`} className="btn-secondary btn-sm">
              {latest.score.wrong.length > 0 ? `看錯題（${latest.score.wrong.length} 題）` : "看成績"}
            </Link>
          </div>
        </>
      ) : (
        <p className="text-ink">還沒考過模擬考。交卷後的成績存在帳號裡，換一台裝置也看得到。</p>
      )}
    </section>
  );
}

function TypeCard({ section, rates }: { section: TopikSection; rates: Map<TopikType["id"], number> }) {
  const id = `kr-topik-${section}`;
  const types = TOPIK_TYPES.filter((type) => type.section === section && TOPIK_BANK.some((set) => set.type === type.id));
  return (
    <section aria-labelledby={id} className={`card stack kr-topik-types kr-topik-types-${section}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="kr-heading text-lg">
          題型練習：{SECTION_LABELS[section]}
        </h2>
        {section === "listen" && <InfoTip label="聽力怎麼念">用裝置的韓文語音念 兩個人用不同音高 可以一直重聽</InfoTip>}
      </div>
      <ul className="kr-topik-type-list">
        {types.map((type) => {
          const rate = rates.get(type.id);
          return (
            <li key={type.id}>
              <Link href={`/korean/topik/practice/${type.id}`} className="kr-topik-type" aria-label={`第 ${type.from}–${type.to} 題 ${type.name}${rate === undefined ? "，還沒練" : `，最近一次答對率 ${rate}%`}`}>
                <span className="min-w-0">
                  <span className="kr-topik-no tabular-nums">
                    第 {type.from}–{type.to} 題
                  </span>
                  <span className="kr-topik-name">{type.name}</span>
                </span>
                {rate === undefined ? <span className="chip">還沒練</span> : <span className={`chip tabular-nums ${rate >= GOOD_RATE ? "chip-success" : ""}`}>答對率 {rate}%</span>}
                <Icon name="chevron-right" className="size-4" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TopikSkeleton() {
  return (
    <LoadingState label="載入 TOPIK 練習…" className="kr-topik-home">
      <Skeleton className="h-52 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
      <Skeleton className="h-96 rounded-2xl" />
    </LoadingState>
  );
}
