import Link from "next/link";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { TOPIK_TYPES, levelLabel } from "../../../lib/topik-rules";
import { LEVEL_LABELS } from "../../../lib/vocab";
import { WRITING_RATINGS, findWritingType, typeOfPrompt } from "../../../lib/writing-rules";
import type { LevelProgress } from "../../../lib/vocab-index";
import type { LatestAttempt } from "../../../service/topik-results";
import type { ShadowView, TodayView } from "../../korean-view";
import { DailyNewPicker } from "./daily-new-picker";

/** 授權與出處寫在 repo 的 LICENSE.md 照使用聲明連地圖授權的做法 */
const LICENSE_URL = "https://github.com/GaeunHome/AllHub-Project/blob/main/src/modules/korean/lib/content/LICENSE.md";

/** 字母表入口的一排字母 */
const STRIP = ["ㄱ", "ㄴ", "ㄷ", "ㅏ", "ㅓ", "ㅗ"];

export function HangulCard() {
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
export function ShadowCard({ view }: { view: ShadowView }) {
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
export function TopikCard({ latest }: { latest: LatestAttempt | null }) {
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

/** TOPIK II 寫作的入口 練過的寫最近一次是哪一型與自評 */
export function WritingCard({ latest }: { latest: { prompt: string; score: number } | null }) {
  const type = latest && findWritingType(typeOfPrompt(latest.prompt));
  return (
    <section aria-labelledby="kr-writing" className="card stack">
      <div className="flex items-center justify-between gap-3">
        <h2 id="kr-writing" className="kr-heading flex items-center gap-2 text-lg">
          <Icon name="pencil" className="size-5" />
          TOPIK II 寫作
        </h2>
        <Link href="/korean/writing" className="card-header-link">
          打開
          <Icon name="chevron-right" className="size-4" />
        </Link>
      </div>
      {latest && type ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-ink">
            最近一次 {type.type} {type.name}
          </span>
          <span className="chip">{WRITING_RATINGS.find((rating) => rating.score === latest.score)?.label ?? `${latest.score} 分`}</span>
        </div>
      ) : (
        <p className="text-ink">51–54 題的題型練習，與 53＋54 一起寫的 50 分鐘模擬寫作</p>
      )}
    </section>
  );
}

/** 每個等級一列 站長選的 */
export function VocabCard({ view, levels }: { view: TodayView; levels: LevelProgress[] }) {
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
