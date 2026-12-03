import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { LEVEL_LABELS } from "../../lib/vocab";
import { VOCAB_TOTAL } from "../../lib/vocab-index";
import { cachedSummary } from "../../service/cached";
import { DailyNewPicker } from "../components/daily-new-picker";
import { KoreanBanner } from "../components/korean-banner";
import { PendingChip } from "../components/pending-chip";
import { WeekDots } from "../components/week-dots";
import { todayView, type TodayView } from "../korean-view";

/** 授權與出處寫在 repo 的 LICENSE.md 照使用聲明連城市照片授權的做法 */
const LICENSE_URL = "https://github.com/GaeunHome/AllHub-Project/blob/main/src/modules/korean/lib/content/LICENSE.md";

/** 第一階段只有單字複習 其他段寫之後開放 */
const COURSE: { title: string; sub: string }[] = [
  { title: "韓文字母", sub: "子音、母音、組字" },
  { title: "收音與發音規則", sub: "連音、硬音化、鼻音化" },
  { title: "文法 1 級", sub: "基本句型、時間與否定" },
  { title: "文法 2 級", sub: "連接與理由" },
];
const STAGE_NUMBERS = ["一", "二", "三", "四", "五"];

/** web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來 */
export function KoreanPage({ info }: { info: ModuleInfo }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <KoreanBanner title={info.name} />
        <CardErrorBoundary>
          <Suspense fallback={<KoreanSkeleton />}>
            <KoreanOverview />
          </Suspense>
        </CardErrorBoundary>
      </div>
    </PageTheme>
  );
}

async function KoreanOverview() {
  const user = await requireModule("korean");
  const view = todayView(await cachedSummary(user.id), VOCAB_TOTAL, new Date());
  return (
    <div className="kr-columns">
      <div className="page-stack gap-6">
        <TodayCard view={view} userId={user.id} />
        {/* 手機單欄時連續天數排在今日複習下面 */}
        <div className="lg:hidden">
          <StreakCard id="kr-streak-narrow" view={view} />
        </div>
        <CourseMap />
      </div>
      <div className="page-stack gap-6">
        <div className="max-lg:hidden">
          <StreakCard id="kr-streak-wide" view={view} />
        </div>
        <VocabCard view={view} />
      </div>
    </div>
  );
}

function TodayCard({ view, userId }: { view: TodayView; userId: string }) {
  return (
    <section aria-labelledby="kr-today" className="card stack">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="kr-today" className="kr-heading text-lg">
          今日複習
        </h2>
        <PendingChip userId={userId} />
      </div>
      <div className="kr-today">
        <div className="kr-today-cell">
          <b>{view.due}</b>
          <span>要複習</span>
        </div>
        <div className="kr-today-cell">
          <b>{view.fresh}</b>
          <span>新單字</span>
        </div>
        <div className="kr-today-cell">
          <b>{view.minutes}</b>
          <span>分鐘左右</span>
        </div>
      </div>
      {view.finished ? (
        <div className="stack gap-3">
          <p className="font-semibold text-ink">今天複習完了，明天要複習 {view.tomorrowDue} 張</p>
          {view.extraNew > 0 && (
            <div className="button-row">
              <Link href="/korean/review?mode=extra" className="btn-primary">
                再學 {view.extraNew} 個新單字
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="button-row">
          <Link href="/korean/review" className="btn-primary">
            開始複習
          </Link>
          {view.fresh > 0 && (
            <Link href="/korean/review?mode=new" className="btn-secondary">
              只學新單字
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

/** 手機與寬螢幕各放一份 藏起來的那份不顯示也不給報讀器 id 分開 */
function StreakCard({ id, view }: { id: string; view: TodayView }) {
  return (
    <section aria-labelledby={id} className="card stack">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="kr-heading text-lg">
          連續 {view.streak} 天
        </h2>
        {view.best > 0 && (
          <span className="chip chip-accent tabular-nums">
            <Icon name="flame" className="size-3" />
            最長 {view.best} 天
          </span>
        )}
      </div>
      <WeekDots week={view.week} />
    </section>
  );
}

function CourseMap() {
  return (
    <section aria-labelledby="kr-course" className="card stack">
      <h2 id="kr-course" className="kr-heading flex items-center gap-2 text-lg">
        <Icon name="book-open" className="size-5" />
        課程地圖
      </h2>
      <ol className="stack">
        {COURSE.map((stage, i) => (
          <li key={stage.title} className="kr-stage">
            <span aria-hidden="true" className="kr-stage-no">
              {STAGE_NUMBERS[i]}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold text-ink">{stage.title}</span>
              <span className="text-sm text-ink">{stage.sub}</span>
            </div>
            <span className="text-sm font-semibold text-ink">之後開放</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function VocabCard({ view }: { view: TodayView }) {
  const percent = view.total === 0 ? 0 : Math.round((view.learned / view.total) * 100);
  return (
    <section aria-labelledby="kr-vocab" className="card stack">
      <h2 id="kr-vocab" className="kr-heading flex items-center gap-2 text-lg">
        <Icon name="bookmark" className="size-5" />
        單字庫
        <InfoTip label="單字庫的來源">國立國語院學習用詞彙的 A 級 中文意思來自韓國語基礎辭典</InfoTip>
      </h2>
      <div className="stack gap-2">
        <div className="flex items-center justify-between gap-3">
          <span className="text-ink">{LEVEL_LABELS.A}</span>
          <span className="font-semibold tabular-nums">
            {view.learned} / {view.total}
          </span>
        </div>
        <div className="kr-meter" role="progressbar" aria-label="學過的單字" aria-valuemin={0} aria-valuemax={view.total} aria-valuenow={view.learned}>
          <span style={{ width: `${percent}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-ink">每天新單字</span>
        <DailyNewPicker value={view.dailyNew} />
      </div>
      <a href={LICENSE_URL} target="_blank" rel="noreferrer" className="link text-sm">
        資料來源與授權
      </a>
    </section>
  );
}

function KoreanSkeleton() {
  return (
    <LoadingState label="載入學習進度…" className="kr-columns">
      <div className="page-stack gap-6">
        <Skeleton className="h-52 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
      <div className="page-stack gap-6">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    </LoadingState>
  );
}
