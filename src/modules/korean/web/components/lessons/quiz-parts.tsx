"use client";

import { useState } from "react";
import { Icon } from "@/core/ui/icon";
import { BLANK, isCorrect, type QuizKind, type QuizQuestion } from "../../../lib/lesson-rules";

// 課的練習與文法複習共用的題目 選項 排序與答完的說明

export const KIND_LABELS: Record<QuizKind, string> = { listen: "聽音選字", pron: "怎麼念", choice: "選擇題", fill: "填空", order: "排序" };

/** 排序 點下面的詞塊排到上面 點上面的拿回來 排完按檢查 */
export function OrderBoard({ question, chosen, onCheck }: { question: QuizQuestion; chosen: string | null; onCheck: (sentence: string) => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const answered = chosen !== null;
  const result = !answered ? undefined : isCorrect(question, chosen) ? "right" : "wrong";
  return (
    <div className="stack gap-3">
      <div className="kr-order-line" data-result={result} lang="ko" aria-label="排好的句子" role="group">
        {picked.length === 0 && <span className="kr-order-empty">點下面的詞塊排成句子</span>}
        {picked.map((index) => (
          <button key={index} type="button" className="kr-chunk" onClick={() => !answered && setPicked(picked.filter((i) => i !== index))}>
            {question.options[index]}
          </button>
        ))}
      </div>
      {!answered && (
        <>
          <div role="group" aria-label="詞塊" className="kr-chunks" lang="ko">
            {question.options.map((chunk, index) =>
              picked.includes(index) ? null : (
                <button key={index} type="button" className="kr-chunk" onClick={() => setPicked([...picked, index])}>
                  {chunk}
                </button>
              ),
            )}
          </div>
          <div className="button-row">
            <button type="button" className="btn-primary" disabled={picked.length < question.options.length} onClick={() => onCheck(picked.map((index) => question.options[index]).join(" "))}>
              檢查
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** 填空的句子 答完把選的放進空格 */
export function FillSentence({ question, chosen }: { question: QuizQuestion; chosen: string | null }) {
  const [before, after] = (question.ko ?? "").split(BLANK);
  return (
    <div className="stack gap-1">
      <p lang="ko" className="kr-quiz-sent">
        {before}
        <span className="kr-blank">{chosen ?? ""}</span>
        {after}
      </p>
      <p className="font-semibold">
        {question.hint && (
          <>
            （<span lang="ko">{question.hint}</span>）
          </>
        )}
        {question.zh}
      </p>
    </div>
  );
}

/** 四個選項 怎麼念的選項加上括號 */
export function QuizOptions({ question, chosen, onChoose }: { question: QuizQuestion; chosen: string | null; onChoose: (option: string) => void }) {
  const answered = chosen !== null;
  const label = (option: string) => (question.kind === "pron" ? `[${option}]` : option);
  return (
    <div role="group" aria-label="選項" className={question.kind === "choice" ? "kr-options kr-options-wide" : "kr-options"} lang="ko">
      {question.options.map((option) => {
        const result = !answered ? undefined : option === question.answer ? "right" : option === chosen ? "wrong" : undefined;
        return (
          // 答完不停用 停用的樣子會把對錯的顏色變淡 改成不理會再按
          <button key={option} type="button" className="kr-option" data-result={result} aria-pressed={option === chosen} onClick={() => !answered && onChoose(option)}>
            {result === "right" && <Icon name="check" className="size-4" />}
            {result === "wrong" && <Icon name="x" className="size-4" />}
            {label(option)}
          </button>
        );
      })}
    </div>
  );
}

/** 答完寫對錯與解說 第一次答錯的會在最後再出一次 */
export function QuizFeedback({ question, chosen, retry }: { question: QuizQuestion; chosen: string | null; retry: boolean }) {
  const right = chosen !== null && isCorrect(question, chosen);
  return (
    <div role="status">
      {chosen !== null && (
        <p className="kr-feedback" data-wrong={right ? undefined : ""}>
          <b>{right ? "答對了。" : retry ? "答錯了。" : "答錯了，這題等一下會再出一次。"}</b>
          {question.kind === "listen" && !right && (
            <>
              剛剛念的是 <span lang="ko">{question.answer}</span>。
            </>
          )}
          {question.kind === "order" && !right && (
            <>
              正確的句子是 <span lang="ko">{question.answer}</span>。
            </>
          )}
          {question.explain}
        </p>
      )}
    </div>
  );
}
