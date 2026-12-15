import Link from "next/link";
import { Icon } from "@/core/ui/icon";
import { findGrammarLesson } from "../../../lib/lessons";
import type { TodayView } from "../../korean-view";
import { PendingChip } from "./pending-chip";
import { WeekDots } from "./week-dots";

// 伺服器元件 不加 use client findGrammarLesson 讀的課程內容只能在伺服器

export function TodayCard({ view, userId }: { view: TodayView; userId: string }) {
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
export function StreakCard({ id, view }: { id: string; view: TodayView }) {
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
