import Link from "next/link";
import { Icon } from "@/core/ui/icon";
import type { CourseStageView } from "../../korean-view";

const STAGE_NUMBERS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];

/** 課不鎖順序 建議的下一課是主色 那一段的編號是朱紅 */
export function CourseMap({ stages }: { stages: CourseStageView[] }) {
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
                <span aria-hidden="true" className="kr-stage-no" data-wide={STAGE_NUMBERS[stage.no - 1].length > 1 ? "" : undefined}>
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
