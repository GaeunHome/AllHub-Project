import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { formatTaipeiMonthDay } from "@/core/time";
import { BackLink } from "@/core/ui/back-link";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { InfoTip } from "@/core/ui/info-tip";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { WRITING_PROMPTS, newMockSeed, promptsOfType, reviewedAllPrompts, writingNote } from "../../lib/writing";
import { MOCK_WRITING_MINUTES, WRITING_RATINGS, WRITING_TYPES, typeOfPrompt, type WritingType } from "../../lib/writing-rules";
import { cachedProgress } from "../../service/cached";
import { WritingResume, type ResumeTarget } from "../components/writing/writing-resume";
import { latestMock, latestOfType, writingRecords, type MockRecord, type WritingRecord } from "../writing-view";

/** 原稿紙的寫法 照 TOPIK 的答案紙 網站的字數也照這套算 */
const SHEET_RULES = [
  "段落開頭空一格",
  "一格一個字，空格也佔一格；空格碰到一列的開頭時不寫",
  "數字與英文兩個字一格，2024 寫成 20 與 24 兩格",
  "標點佔一格，句號與逗號後面不用再空一格；碰到列尾時跟最後一個字擠在同一格",
  "問號與驚嘆號後面空一格",
];

const ratingLabel = (score: number) => WRITING_RATINGS.find((rating) => rating.score === score)?.label ?? `${score} 分`;

export function KoreanWritingPage({ info }: { info: ModuleInfo }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack gap-6">
        <div className="stack gap-3">
          <div>
            <BackLink href="/korean">韓文學習</BackLink>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="kr-heading text-2xl sm:text-3xl">TOPIK II 寫作</h1>
            <InfoTip label="題目的來源">{writingNote(reviewedAllPrompts(WRITING_PROMPTS))}</InfoTip>
          </div>
        </div>
        <CardErrorBoundary>
          <Suspense fallback={<WritingSkeleton />}>
            <WritingOverview />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function WritingOverview() {
  const user = await requireModule("korean");
  const rows = await cachedProgress(user.id);
  const records = writingRecords(rows);
  const targets: ResumeTarget[] = WRITING_TYPES.flatMap((type) =>
    promptsOfType(type.type).map((prompt, i, all) => ({ prompt: prompt.id, label: `${type.type} ${type.name}`, no: i + 1, total: all.length, href: `/korean/writing/practice/${type.type}?id=${prompt.id}` })),
  );
  // 每次打開給一個新的種子 抽到的題目跟上一次不一樣
  const mockHref = `/korean/writing/mock?seed=${newMockSeed()}`;
  return (
    <div className="kr-wr-home">
      <MockCard userId={user.id} targets={targets} mock={latestMock(rows)} mockHref={mockHref} />
      <section aria-labelledby="kr-wr-rules" className="card stack kr-wr-home-rules">
        <div className="flex items-center gap-2">
          <h2 id="kr-wr-rules" className="kr-heading text-lg">
            原稿紙怎麼寫
          </h2>
          <InfoTip label="字數怎麼算">字數是用掉的格數 換段時上一列剩下的格子也算</InfoTip>
        </div>
        <ol className="kr-wr-rules-list">
          {SHEET_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="kr-wr-types" className="stack kr-wr-home-types">
        <h2 id="kr-wr-types" className="kr-heading text-lg">
          題型練習
        </h2>
        <div className="kr-wr-types">
          {WRITING_TYPES.map((type) => (
            <TypeCard key={type.type} type={type} count={promptsOfType(type.type).length} latest={latestOfType(records, type.type)} />
          ))}
        </div>
      </section>
    </div>
  );
}

function MockCard({ userId, targets, mock, mockHref }: { userId: string; targets: ResumeTarget[]; mock: MockRecord | null; mockHref: string }) {
  const lengthOf = (type: 53 | 54) => mock?.parts.find((part) => typeOfPrompt(part.prompt) === type)?.length;
  return (
    <section aria-labelledby="kr-wr-mock" className="card stack kr-wr-home-mock">
      <h2 id="kr-wr-mock" className="kr-heading text-lg">
        模擬寫作
      </h2>
      <WritingResume userId={userId} targets={targets} />
      <div className="kr-topik-choice">
        <b>53＋54 一起寫，{MOCK_WRITING_MINUTES} 分鐘</b>
        <p>跟正式考試一樣時間到自動交卷，寫的時候沒有寫法提示</p>
        {mock && (
          <p className="tabular-nums">
            最近一次 {formatTaipeiMonthDay(new Date(mock.at))}
            {lengthOf(53) !== undefined && `，53 題約 ${lengthOf(53)! * 10} 字`}
            {lengthOf(54) !== undefined && `，54 題約 ${lengthOf(54)! * 10} 字`}
          </p>
        )}
        <Link href={mockHref} className="btn-primary">
          開始模擬寫作
        </Link>
      </div>
    </section>
  );
}

function TypeCard({ type, count, latest }: { type: WritingType; count: number; latest: (WritingRecord & { prompt: string }) | null }) {
  const id = `kr-wr-type-${type.type}`;
  return (
    <section aria-labelledby={id} className="card kr-wr-type">
      <div className="kr-wr-type-top">
        <span className="kr-wr-no" aria-hidden="true">
          {type.type}
        </span>
        <div className="min-w-0">
          <h3 id={id} className="kr-heading text-lg">
            <span className="sr-only">第 {type.type} 題 </span>
            {type.name}
          </h3>
          <p>{type.desc}</p>
        </div>
      </div>
      <dl className="kr-wr-facts">
        <div>
          <dt>要寫</dt>
          <dd>{type.need}</dd>
        </div>
        <div>
          <dt>配分</dt>
          <dd>{type.points} 分</dd>
        </div>
        <div>
          <dt>題庫</dt>
          <dd>{count} 題</dd>
        </div>
      </dl>
      <div className="kr-wr-type-foot">
        {latest ? (
          <p className="kr-wr-last">
            <span className="tabular-nums">{formatTaipeiMonthDay(new Date(latest.at))}</span>
            <span className={`chip ${latest.score === 100 ? "chip-success" : ""}`}>{ratingLabel(latest.score)}</span>
          </p>
        ) : (
          <p className="kr-wr-last">還沒練過</p>
        )}
        <Link href={`/korean/writing/practice/${type.type}`} className={latest ? "btn-secondary btn-sm" : "btn-primary btn-sm"} aria-label={`練習第 ${type.type} 題 ${type.name}`}>
          {latest ? "練習" : "開始練習"}
        </Link>
      </div>
    </section>
  );
}

function WritingSkeleton() {
  return (
    <LoadingState label="載入寫作練習…" className="kr-wr-home">
      <Skeleton className="h-56 rounded-2xl" />
      <Skeleton className="h-56 rounded-2xl" />
      <Skeleton className="h-72 rounded-2xl" />
    </LoadingState>
  );
}
