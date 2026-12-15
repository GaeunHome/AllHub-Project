"use client";

import Link from "next/link";
import { useId } from "react";
import { BackLink } from "@/core/ui/back-link";
import { Icon } from "@/core/ui/icon";
import type { TopikItem } from "../../../lib/topik";
import { LEVEL_CUTS, SPEAKER_PITCH, levelLabel, ratePercent, scoreSheet, type TopikLevel } from "../../../lib/topik-rules";
import { useKoreanVoice } from "../../speech";
import { useSayScript } from "../speak-button";
import { OptionList, QuestionStem, ScriptView, TranslationView, WordChips, typeName } from "./topik-parts";

type TopikResultProps = {
  title: string;
  /** 交卷的時間 已經寫好的 例如 12/3 21:05 */
  when: string;
  items: TopikItem[];
  chosen: Record<string, number>;
  /** 這一份最高分與考了幾次 還沒存檔時是 null */
  best: { total: number; level: TopikLevel; attempts: number } | null;
  retakeHref: string;
  /** 交卷後還沒存檔 failed 是送不出去 */
  saving?: "saving" | "failed";
};

/** 答對率低於這個的題型標成紅字 */
const LOW_RATE = 60;
const MAX_TOTAL = 200;

/** 總分 兩條門檻 各題型答對率 錯題逐題回顧 */
export function TopikResult({ title, when, items, chosen, best, retakeHref, saving }: TopikResultProps) {
  const score = scoreSheet(
    items.map((item) => ({ id: item.id, type: item.type, points: item.points, answer: item.answer })),
    chosen,
  );
  const wrong = items.filter((item) => score.wrong.includes(item.id));
  const wrongId = useId();
  const sayScript = useSayScript(useKoreanVoice());
  const play = (item: TopikItem) => sayScript((item.script ?? []).map((line) => ({ text: line.ko, pitch: SPEAKER_PITCH[line.who] })));
  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean/topik">TOPIK I 練習</BackLink>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="kr-heading text-2xl sm:text-3xl">模擬考成績</h1>
          <span className="chip tabular-nums">
            {when} {title}
          </span>
        </div>
      </div>
      <div className="kr-lesson">
        <section aria-label="總分" className="card stack">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="kr-topik-big">
              <b>{score.total}</b>
              <span>/ {MAX_TOTAL}</span>
            </p>
            <span className="kr-topik-stamp">{levelLabel(score.level)}</span>
          </div>
          <ScoreBar total={score.total} />
          <div className="kr-topik-cells">
            <div className="kr-today-cell">
              <b>{score.listen}</b>
              <span>聽力 / 100</span>
            </div>
            <div className="kr-today-cell">
              <b>{score.read}</b>
              <span>閱讀 / 100</span>
            </div>
          </div>
          {best && best.attempts > 1 && (
            <p className="text-ink">
              這一份考了 {best.attempts} 次，最高 {best.total} 分（{levelLabel(best.level)}）
            </p>
          )}
          {saving && <p role="status">{saving === "saving" ? "存檔中…" : "還沒存檔，下次打開韓文學習時會再送一次"}</p>}
          <div className="button-row">
            {wrong.length > 0 && (
              <a href={`#${wrongId}`} className="btn-primary">
                看錯題（{wrong.length} 題）
              </a>
            )}
            <Link href={retakeHref} className="btn-secondary">
              再考一次
            </Link>
          </div>
        </section>
        <section aria-labelledby={`${wrongId}-types`} className="card stack">
          <h2 id={`${wrongId}-types`} className="kr-heading text-lg">
            各題型答對率
          </h2>
          <ul className="kr-topik-rates">
            {score.byType.map((rate) => {
              const percent = ratePercent(rate);
              return (
                <li key={rate.type}>
                  <Link href={`/korean/topik/practice/${rate.type}`} className="kr-topik-rate">
                    <span>{typeName(rate.type)}</span>
                    <span className="kr-topik-pct" data-low={percent < LOW_RATE ? "" : undefined}>
                      {percent}%
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p>答對率低的題型，可以到題型練習多練幾次。</p>
        </section>
      </div>
      <section id={wrongId} aria-labelledby={`${wrongId}-title`} className="card stack" tabIndex={-1}>
        <h2 id={`${wrongId}-title`} className="kr-heading text-lg">
          錯題回顧
        </h2>
        {wrong.length === 0 ? <p className="font-semibold">全部答對了。</p> : wrong.map((item) => <WrongItem key={item.id} item={item} chosen={chosen[item.id] ?? 0} play={play} />)}
      </section>
    </div>
  );
}

/** 分數條 兩條朱紅的線是 1 級與 2 級的門檻 */
function ScoreBar({ total }: { total: number }) {
  const at = (value: number) => `${(value / MAX_TOTAL) * 100}%`;
  return (
    <div className="stack gap-1">
      <div className="kr-topik-bar" role="meter" aria-label="總分" aria-valuemin={0} aria-valuemax={MAX_TOTAL} aria-valuenow={total}>
        <span className="kr-topik-bar-fill" style={{ width: at(total) }} />
        <span className="kr-topik-cut" style={{ left: at(LEVEL_CUTS[1]) }} />
        <span className="kr-topik-cut" style={{ left: at(LEVEL_CUTS[2]) }} />
      </div>
      <div className="kr-topik-marks" aria-hidden="true">
        <span style={{ left: at(LEVEL_CUTS[1]) }}>1 級 {LEVEL_CUTS[1]}</span>
        <span style={{ left: at(LEVEL_CUTS[2]) }}>2 級 {LEVEL_CUTS[2]}</span>
      </div>
    </div>
  );
}

function WrongItem({ item, chosen, play }: { item: TopikItem; chosen: number; play: (item: TopikItem) => void }) {
  return (
    <article className="kr-topik-wrong stack" aria-label={`第 ${item.no} 題`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          第 {item.no} 題 {typeName(item.type)}
        </h3>
        <span className="chip chip-danger">{chosen === 0 ? "沒有作答" : "答錯"}</span>
      </div>
      <QuestionStem item={item} />
      <OptionList item={item} chosen={chosen === 0 ? null : chosen} reveal />
      <p className="kr-feedback" data-wrong="">
        {item.explain}
      </p>
      {item.words && item.words.length > 0 && <WordChips words={item.words} />}
      {item.script && (
        <details className="disclosure">
          <summary>{item.script.length > 1 ? "對話稿" : "念的句子"}</summary>
          <div className="stack gap-3 pt-3">
            <ScriptView script={item.script} />
            <div className="button-row">
              <button type="button" className="btn-secondary btn-sm" onClick={() => play(item)}>
                <Icon name="volume-2" className="size-4" />
                念這段
              </button>
            </div>
          </div>
        </details>
      )}
      {item.passage && (
        <details className="disclosure">
          <summary>中文翻譯</summary>
          <div className="pt-3">
            <TranslationView item={item} />
          </div>
        </details>
      )}
    </article>
  );
}
