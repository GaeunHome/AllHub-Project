"use client";

import { useState } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { formatClock } from "../../../lib/topik-rules";
import { WRITING_RATINGS, blankMatch, countCells, findWritingType, lengthState, type BlankMark, type ChartPrompt, type EssayPrompt, type FillPrompt, type WritingScore } from "../../../lib/writing-rules";

const MARKS: readonly BlankMark[] = ["㉠", "㉡"];

/** 存檔的狀態 跟跟讀一樣 */
export type SaveState = "idle" | "saving" | "saved" | "failed";

/** 照跟讀的做法自評 要再練 差不多 很好 */
export function SelfRating({ value, save, onRate }: { value: WritingScore | null; save: SaveState; onRate: (score: WritingScore) => void }) {
  return (
    <div className="stack gap-3">
      <div className="flex items-center gap-2">
        <h3 className="kr-heading">自己覺得</h3>
        <InfoTip label="自評存在哪裡">自評與字數存在帳號 文章只存在這台裝置</InfoTip>
      </div>
      <div role="group" aria-label="自己覺得" className="kr-self">
        {WRITING_RATINGS.map((option) => (
          <button key={option.score} type="button" className="kr-self-button" aria-pressed={value === option.score} onClick={() => onRate(option.score)}>
            {option.label}
          </button>
        ))}
      </div>
      <p role="status" className="text-ink">
        {save === "saving" ? "存檔中…" : save === "saved" ? "自評已存檔" : save === "failed" ? "還沒存檔，下次打開韓文學習時再送" : ""}
      </p>
    </div>
  );
}

/** 51 52 交卷後 左邊是中文翻譯與生詞 右邊每個空格寫的與參考答案 */
export function FillResult({ prompt, blanks }: { prompt: FillPrompt; blanks: Record<BlankMark, string> }) {
  return (
    <div className="kr-wr-fill">
      <section aria-labelledby="kr-wr-zh" className="card stack">
        <h2 id="kr-wr-zh" className="kr-heading text-lg">
          中文翻譯
        </h2>
        {prompt.titleZh && <p className="font-semibold">{prompt.titleZh}</p>}
        {prompt.zh.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
        <WordList words={prompt.words} />
      </section>
      <section aria-labelledby="kr-wr-answer" className="card stack">
        <h2 id="kr-wr-answer" className="kr-heading text-lg">
          參考答案
        </h2>
        {MARKS.map((mark) => {
          const blank = prompt.blanks[mark];
          const mine = blanks[mark].trim();
          const match = blankMatch(mine, blank);
          return (
            <div key={mark} className="kr-wr-res">
              <span className="kr-wr-mark">{mark}</span>
              <dl className="kr-wr-dl">
                <div>
                  <dt>你寫的</dt>
                  <dd className="kr-wr-ko kr-wr-mine" lang="ko">
                    {mine === "" ? "沒有寫" : mine}
                    {match && (
                      <span className="kr-wr-same">
                        <Icon name="circle-check" />
                        {match === "answer" ? "跟參考答案一樣" : "是也可以的寫法"}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>參考答案</dt>
                  <dd className="kr-wr-ko font-bold" lang="ko">
                    {blank.answer}
                  </dd>
                </div>
                <div>
                  <dt>也可以</dt>
                  <dd lang="ko">
                    <ul>
                      {blank.also.map((also) => (
                        <li key={also} className="kr-wr-ko">
                          {also}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              </dl>
            </div>
          );
        })}
        <div className="notice">
          <b className="shrink-0">要注意</b>
          <span>{prompt.note}</span>
        </div>
      </section>
    </div>
  );
}

function WordList({ words }: { words: FillPrompt["words"] }) {
  return (
    <div className="kr-wr-group">
      <h3>生詞</h3>
      <ul className="kr-wr-exprs">
        {words.map((word) => (
          <li key={word.ko}>
            <b className="kr-wr-ko" lang="ko">
              {word.ko}
            </b>
            <span>{word.zh}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const paragraphs = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");

/** 每一型都要自己對一次的寫法 字數由網站判斷 */
const GENERAL_CHECKS: Record<53 | 54, readonly string[]> = {
  53: ["整篇用 -(ㄴ/는)다 的文章體，沒有 -아요/어요 與 -습니다", "用了比較與變化的說法，例如 -에서 -(으)로 늘다、-(으)ㄴ 반면", "有開頭，最後有收尾的一句", "沒寫標題，也沒加資料以外的意見"],
  54: ["整篇用 -(ㄴ/는)다 的文章體，沒有 -아요/어요 與 -습니다", "有開頭、本文與結論，每一段的開頭空一格", "沒有照抄題目的句子", "用了連接段落的說法，例如 먼저、또한、따라서"],
};

/** 53 54 交卷後 寫的與範文並排 下面是範文用到的說法與自我檢查 */
export function TextResult({ prompt, text, count, usedMs, idPrefix = "kr-wr" }: { prompt: ChartPrompt | EssayPrompt; text: string; count: number; usedMs: number | null; idPrefix?: string }) {
  const checks = [...prompt.points, ...GENERAL_CHECKS[prompt.type]];
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const state = lengthState(prompt.type, count);
  const range = findWritingType(prompt.type)!.range!;
  const total = checks.length + 1;
  const done = checked.size + (state === "ok" ? 1 : 0);
  const toggle = (index: number) =>
    setChecked((now) => {
      const next = new Set(now);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  return (
    <div className="stack gap-6">
      <div className="kr-wr-summary">
        <div className="kr-today-cell">
          <b>{count}</b>
          <span>{state === "ok" ? "字 在範圍內" : state === "short" ? `字 還差 ${range[0] - count}` : `字 超過 ${count - range[1]}`}</span>
        </div>
        <div className="kr-today-cell">
          <b>{usedMs === null ? "—" : formatClock(usedMs)}</b>
          <span>用的時間</span>
        </div>
        <div className="kr-today-cell">
          <b>
            {done} / {total}
          </b>
          <span>自我檢查</span>
        </div>
      </div>
      <div className="kr-wr-compare">
        <section aria-labelledby={`${idPrefix}-mine`} className="card stack">
          <h2 id={`${idPrefix}-mine`} className="kr-heading text-lg">
            你寫的
          </h2>
          <div className="kr-wr-essay" lang="ko">
            {paragraphs(text).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </section>
        <section aria-labelledby={`${idPrefix}-model`} className="card stack">
          <div className="flex items-center gap-2">
            <h2 id={`${idPrefix}-model`} className="kr-heading text-lg">
              範文
            </h2>
            <InfoTip label="範文">範文由 AI 撰寫 照原稿紙算 {countCells(prompt.model)} 字</InfoTip>
          </div>
          <div className="kr-wr-essay" lang="ko">
            {paragraphs(prompt.model).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
          <details className="disclosure">
            <summary>範文的中文</summary>
            <div className="stack gap-2">
              {paragraphs(prompt.modelZh).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </details>
        </section>
      </div>
      <div className="kr-wr-after">
        <section aria-labelledby={`${idPrefix}-checks`} className="card stack">
          <div className="flex items-center justify-between gap-2">
            <h2 id={`${idPrefix}-checks`} className="kr-heading text-lg">
              自我檢查
            </h2>
            <span className="chip tabular-nums">
              {done} / {total}
            </span>
          </div>
          <div className="kr-wr-group">
            <h3>這一題的重點</h3>
            {prompt.points.map((point, i) => (
              <CheckRow key={point} label={point} checked={checked.has(i)} onToggle={() => toggle(i)} />
            ))}
          </div>
          <div className="kr-wr-group">
            <h3>寫法</h3>
            {GENERAL_CHECKS[prompt.type].map((label, i) => (
              <CheckRow key={label} label={label} checked={checked.has(prompt.points.length + i)} onToggle={() => toggle(prompt.points.length + i)} />
            ))}
            <div className="kr-wr-check" data-auto="">
              <span className="kr-wr-auto" data-state={state === "ok" ? "ok" : "no"}>
                <Icon name={state === "ok" ? "check" : "x"} />
              </span>
              <span>
                字數在 {range[0]}–{range[1]} 字內（{count} 字，網站算的）
              </span>
            </div>
          </div>
        </section>
        <section aria-labelledby={`${idPrefix}-exprs`} className="card stack">
          <h2 id={`${idPrefix}-exprs`} className="kr-heading text-lg">
            範文用到的說法
          </h2>
          <ul className="kr-wr-exprs">
            {prompt.expressions.map((expression) => (
              <li key={expression.ko}>
                <b className="kr-wr-ko" lang="ko">
                  {expression.ko}
                </b>
                <span>{expression.zh}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function CheckRow({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <label className="kr-wr-check">
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span>{label}</span>
    </label>
  );
}
