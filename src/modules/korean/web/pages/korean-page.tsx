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
import { COURSE_STAGES, findGrammarLesson } from "../../lib/lessons";
import { SHADOW_SETS } from "../../lib/shadowing";
import { TOPIK_TYPES, levelLabel } from "../../lib/topik-rules";
import { LEVEL_LABELS } from "../../lib/vocab";
import { levelProgress, VOCAB_TOTAL, type LevelProgress } from "../../lib/vocab-index";
import { cachedGrammarCards, cachedLearnedIds, cachedProgress, cachedSummary, cachedTopikProgress } from "../../service/cached";
import { DailyNewPicker } from "../components/daily-new-picker";
import { KoreanBanner } from "../components/korean-banner";
import { PendingChip } from "../components/pending-chip";
import { WeekDots } from "../components/week-dots";
import { courseView, shadowView, todayView, type CourseStageView, type ShadowView, type TodayView } from "../korean-view";
import { latestAttempt, type LatestAttempt } from "../../service/topik-results";

/** 授權與出處寫在 repo 的 LICENSE.md 照使用聲明連城市照片授權的做法 */
const LICENSE_URL = "https://github.com/GaeunHome/AllHub-Project/blob/main/src/modules/korean/lib/content/LICENSE.md";

const STAGE_NUMBERS = ["一", "二", "三", "四", "五", "六", "七", "八"];

/** 字母表入口的一排字母 */
const STRIP = ["ㄱ", "ㄴ", "ㄷ", "ㅏ", "ㅓ", "ㅗ"];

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
  const [summary, progress, learned, topik, grammar] = await Promise.all([cachedSummary(user.id), cachedProgress(user.id), cachedLearnedIds(user.id), cachedTopikProgress(user.id), cachedGrammarCards(user.id)]);
  const now = new Date();
  const view = todayView(summary, VOCAB_TOTAL, now, grammar);
  const course = courseView(COURSE_STAGES, progress);
  const shadow = shadowView(SHADOW_SETS, progress, now);
  return (
    <div className="kr-columns">
      <div className="page-stack gap-6">
        <TodayCard view={view} userId={user.id} />
        {/* 手機單欄時連續天數排在今日複習下面 */}
        <div className="lg:hidden">
          <StreakCard id="kr-streak-narrow" view={view} />
        </div>
        <CourseMap stages={course.stages} />
      </div>
      <div className="page-stack gap-6">
        <div className="max-lg:hidden">
          <StreakCard id="kr-streak-wide" view={view} />
        </div>
        <HangulCard />
        <ShadowCard view={shadow} />
        <TopikCard latest={latestAttempt(topik)} />
        <VocabCard view={view} levels={levelProgress(learned)} />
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
          <p className="font-semibold text-ink">
            {view.grammar.length > 0 ? "單字今天複習完了" : "今天複習完了"}，明天要複習 {view.tomorrowDue} 張
          </p>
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
      {view.grammar.length > 0 && (
        <div className="kr-grammar-due">
          <div className="stack gap-2">
            <p className="font-semibold text-ink">文法複習 {view.grammar.length} 課</p>
            <ul className="kr-forms" aria-label="今天要複習的文法">
              {view.grammar.map((id) => (
                <li key={id} lang="ko" className="kr-form">
                  {findGrammarLesson(id)?.ko ?? id}
                </li>
              ))}
            </ul>
          </div>
          <Link href="/korean/grammar-review" className="btn-primary">
            複習文法
          </Link>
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

/** 課不鎖順序 建議的下一課是主色 那一段的編號是朱紅 */
function CourseMap({ stages }: { stages: CourseStageView[] }) {
  return (
    <section aria-labelledby="kr-course" className="card stack">
      <h2 id="kr-course" className="kr-heading flex items-center gap-2 text-lg">
        <Icon name="book-open" className="size-5" />
        課程地圖
      </h2>
      {/* 站長選的目錄樣稿 一段一列 只展開正在學的那一段 其他點了才展開 */}
      <ol className="kr-toc">
        {stages.map((stage) => (
          <li key={stage.no}>
            <details className="kr-toc-stage" open={stage.current}>
              <summary className="kr-toc-head" data-now={stage.current ? "" : undefined} data-full={stage.done === stage.total ? "" : undefined}>
                <span aria-hidden="true" className="kr-stage-no">
                  {STAGE_NUMBERS[stage.no - 1]}
                </span>
                <span className="kr-toc-title">
                  <span className="font-semibold text-ink">{stage.title}</span>
                  <span className="text-sm text-ink-soft">{stage.sub}</span>
                </span>
                <span className="kr-toc-count">
                  {stage.done === stage.total && <Icon name="check" className="size-4" />}
                  {stage.done} / {stage.total}
                </span>
                <span className="kr-meter kr-toc-meter" role="progressbar" aria-label={`${stage.title}完成的課`} aria-valuemin={0} aria-valuemax={stage.total} aria-valuenow={stage.done}>
                  <span style={{ width: `${Math.round((stage.done / stage.total) * 100)}%` }} />
                </span>
                <Icon name="chevron-down" className="kr-toc-chevron size-4" />
              </summary>
              <ol className="kr-lessons" aria-label={`${stage.title}的課`}>
                {stage.lessons.map((lesson, i) => (
                  <li key={lesson.id}>
                    <Link href={`/korean/lessons/${lesson.id}`} className="kr-lesson-row" data-done={lesson.done ? "" : undefined} data-next={lesson.next ? "" : undefined} aria-label={`${lesson.name}${lesson.done ? "，已完成" : lesson.next ? "，建議的下一課" : ""}`}>
                      <span aria-hidden="true" className="kr-lesson-no">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {lesson.done ? <Icon name="check" className="kr-lesson-mark size-4" /> : <span aria-hidden="true" className="kr-lesson-dot" />}
                      <span className="kr-lesson-name">
                        {lesson.ko && (
                          <span lang="ko" className="kr-display">
                            {lesson.ko}
                          </span>
                        )}
                        <span className="kr-lesson-zh">{lesson.title}</span>
                      </span>
                      {lesson.next && (
                        <span aria-hidden="true" className="kr-lesson-next">
                          下一課
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ol>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HangulCard() {
  return (
    <section aria-labelledby="kr-hangul" className="card stack">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kr-hangul" className="kr-heading flex items-center gap-2 text-lg">
          <Icon name="hangul" className="size-5" />
          韓文字母表
        </h2>
        <Link href="/korean/hangul" className="card-header-link">
          打開
          <Icon name="chevron-right" className="size-4" />
        </Link>
      </div>
      <div className="kr-jamo-strip" aria-hidden="true" lang="ko">
        {STRIP.map((jamo) => (
          <span key={jamo} className="kr-jamo-mini">
            {jamo}
          </span>
        ))}
      </div>
    </section>
  );
}

/** 今天的跟讀 寫第一句與中文 下面每一組一顆膠囊 練過的打勾 今天的是主色 */
function ShadowCard({ view }: { view: ShadowView }) {
  if (!view.today) return null;
  const practiced = view.sets.filter((set) => set.done).length;
  return (
    <section aria-labelledby="kr-shadow" className="card stack">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kr-shadow" className="kr-heading flex items-center gap-2 text-lg">
          <Icon name="message-circle" className="size-5" />
          今天的跟讀
        </h2>
        <span className="font-semibold text-ink-soft">第 {view.today.no} 組</span>
      </div>
      <div className="stack gap-1">
        <span className="font-semibold text-ink">{view.today.title}</span>
        <p lang="ko" className="kr-display text-xl font-semibold">
          {view.today.ko}
        </p>
        <p>{view.today.zh}</p>
      </div>
      <div className="button-row items-center">
        <Link href="/korean/shadowing" className={view.practicedToday ? "btn-secondary" : "btn-primary"}>
          {view.practicedToday ? "再練一次" : "開始跟讀"}
        </Link>
        {view.practicedToday ? (
          <span className="inline-flex items-center gap-1 font-semibold text-success">
            <Icon name="check" className="size-4" />
            今天練過了
          </span>
        ) : (
          <span className="font-semibold">{view.today.count} 句</span>
        )}
      </div>
      {/* 站長選的樣稿 每一組一個圓點 跟這週的圓圈同一種樣子 組名給報讀器與滑過 */}
      <div className="kr-sets">
        <div className="flex justify-between gap-2 text-sm font-semibold">
          <span>{view.sets.length} 組</span>
          <span>練過 {practiced} 組</span>
        </div>
        <ul className="kr-set-dots" aria-label="跟讀的每一組">
          {view.sets.map((set) => {
            const name = `第 ${set.no} 組 ${set.title}${set.done ? "，練過了" : ""}${set.today ? "，今天的跟讀" : ""}`;
            return (
              <li key={set.id}>
                <Link href={`/korean/shadowing?set=${set.id}`} className="kr-set-dot" data-done={set.done ? "" : undefined} data-today={set.today ? "" : undefined} aria-label={name} title={`第 ${set.no} 組 ${set.title}`}>
                  {set.done ? <Icon name="check" className="size-3.5" /> : set.no}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** TOPIK I 練習的入口 考過模擬考的寫最近一次的總分與估計級數 */
function TopikCard({ latest }: { latest: LatestAttempt | null }) {
  const count = (section: "listen" | "read") => TOPIK_TYPES.filter((type) => type.section === section).length;
  return (
    <section aria-labelledby="kr-topik" className="card stack">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kr-topik" className="kr-heading flex items-center gap-2 text-lg">
          <Icon name="graduation-cap" className="size-5" />
          TOPIK I 練習
        </h2>
        <Link href="/korean/topik" className="card-header-link">
          打開
          <Icon name="chevron-right" className="size-4" />
        </Link>
      </div>
      {latest ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink tabular-nums">
            最近一次 {latest.title} {latest.score.total} / 200
          </span>
          <span className="chip chip-accent">{levelLabel(latest.score.level)}</span>
        </div>
      ) : (
        <p className="text-ink">
          完整與迷你模擬考，聽力 {count("listen")} 種、閱讀 {count("read")} 種題型練習
        </p>
      )}
    </section>
  );
}

/** 初級 A 與中級 B 各一列 站長選的 */
function VocabCard({ view, levels }: { view: TodayView; levels: LevelProgress[] }) {
  return (
    <section aria-labelledby="kr-vocab" className="card stack">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kr-vocab" className="kr-heading flex items-center gap-2 text-lg">
          <Icon name="bookmark" className="size-5" />
          單字庫
          <InfoTip label="單字庫的來源">國立國語院學習用詞彙的 A 級與 B 級 中文意思來自韓國語基礎辭典</InfoTip>
        </h2>
        <Link href="/korean/words" className="card-header-link">
          看全部
          <Icon name="chevron-right" className="size-4" />
        </Link>
      </div>
      {levels.map((row) => (
        <div key={row.level} className="stack gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink">{LEVEL_LABELS[row.level]}</span>
            <span className="font-semibold tabular-nums">
              {row.learned} / {row.total}
            </span>
          </div>
          <div className="kr-meter" role="progressbar" aria-label={`${LEVEL_LABELS[row.level]}學過的單字`} aria-valuemin={0} aria-valuemax={row.total} aria-valuenow={row.learned}>
            <span style={{ width: `${row.total === 0 ? 0 : Math.round((row.learned / row.total) * 100)}%` }} />
          </div>
        </div>
      ))}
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
