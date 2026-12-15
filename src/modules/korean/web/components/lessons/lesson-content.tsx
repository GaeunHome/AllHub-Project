"use client";

import { useId } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { sourceNote, type GrammarSentence, type Lesson, type LessonTable, type SayCell } from "../../../lib/lesson-rules";

export type Say = (text: string, rate?: number) => void;

export function RuleDemoRow({ demo }: { demo: NonNullable<Lesson["demo"]> }) {
  return (
    <div className="stack gap-2">
      <div className="kr-syls" lang="ko" aria-label={`${demo.from.join("")} 念成 ${demo.to.join("")}`} role="img">
        {demo.from.map((text, i) => (
          <span key={`f${i}`} className="kr-syl">
            {text}
          </span>
        ))}
        <Icon name="chevron-right" className="size-4" />
        {demo.to.map((text, i) => (
          <span key={`t${i}`} className="kr-syl" data-said="">
            {text}
          </span>
        ))}
      </div>
      <p>{demo.note}</p>
    </div>
  );
}

function SayButton({ cell, say }: { cell: SayCell | null; say: Say }) {
  if (!cell) return <span className="kr-say" data-mute="">沒有</span>;
  if (cell.mute)
    return (
      <span lang="ko" className="kr-say" data-mute="">
        {cell.text}
      </span>
    );
  const text = cell.say ?? cell.text;
  return (
    <button type="button" className="kr-say" aria-label={`念 ${text}`} onClick={() => say(text)}>
      <b lang="ko">{cell.text}</b>
      {cell.note && <small>{cell.note}</small>}
      <Icon name="volume-2" />
    </button>
  );
}

/** 文法課的變化表 只顯示不念 標色的欄是變化後的樣子 */
function ConjTable({ table }: { table: LessonTable }) {
  const hl = new Set(table.highlight ?? []);
  return (
    <div className="kr-conj-wrap">
      <table className="kr-conj">
        <thead>
          <tr>
            {(table.columns ?? []).map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>
              {row.cells.map((cell, j) => (
                <td key={j} className={hl.has(j) ? "kr-hl" : undefined}>
                  {cell?.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 有欄名的是對照表 沒有的是一格一個字母 跟字母表一樣 */
export function LessonTableView({ table, say }: { table: LessonTable; say: Say }) {
  if (table.conj) return <ConjTable table={table} />;
  if (table.columns) {
    return (
      <table className="kr-cmp">
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>
              {row.cells.map((cell, j) => (
                <td key={j}>
                  <SayButton cell={cell} say={say} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <div className="stack gap-4">
      {table.rows.map((row, i) => (
        <div key={i} className="stack gap-2">
          {row.label && <h3 className="text-sm font-semibold">{row.label}</h3>}
          <div className="kr-jamo-grid">
            {row.cells.map((cell, j) =>
              cell ? (
                <button key={j} type="button" className="kr-jamo" aria-label={`${cell.text} 念 ${cell.say ?? cell.text}`} onClick={() => say(cell.say ?? cell.text)}>
                  <b lang="ko">{cell.text}</b>
                  {cell.note && <span className="kr-jamo-rom">{cell.note}</span>}
                  {cell.say && cell.say !== cell.text && (
                    <span lang="ko" className="kr-jamo-name">
                      {cell.say}
                    </span>
                  )}
                </button>
              ) : null,
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Examples({ examples, say }: { examples: NonNullable<Lesson["examples"]>; say: Say }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="card stack">
      <h2 id={headingId} className="kr-heading text-lg">
        例詞
      </h2>
      <div>
        {examples.map((example) => (
          <div key={example.ko} className="kr-ex">
            <button type="button" className="btn-secondary btn-icon" aria-label={`念 ${example.ko}`} onClick={() => say(example.ko)}>
              <Icon name="volume-2" />
            </button>
            <div className="min-w-0">
              <div className="kr-ex-word">
                <span lang="ko">{example.ko}</span> <span className="kr-pron-text" lang="ko">[{example.pron}]</span>
              </div>
              <div>{example.zh}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** 例句裡這一課的形式標色 照出現的順序找 */
function marked(ko: string, marks: string[]) {
  const parts: { text: string; mark: boolean }[] = [];
  let at = 0;
  for (const mark of marks) {
    const found = ko.indexOf(mark, at);
    if (found < 0) continue;
    if (found > at) parts.push({ text: ko.slice(at, found), mark: false });
    parts.push({ text: mark, mark: true });
    at = found + mark.length;
  }
  if (at < ko.length) parts.push({ text: ko.slice(at), mark: false });
  return parts.map((part, i) => (part.mark ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>));
}

export function Sentences({ sentences, say }: { sentences: GrammarSentence[]; say: Say }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="card stack">
      <h2 id={headingId} className="kr-heading text-lg">
        例句
      </h2>
      <div>
        {sentences.map((sentence) => (
          <div key={sentence.ko} className="kr-ex">
            <button type="button" className="btn-secondary btn-icon" aria-label={`念 ${sentence.ko}`} onClick={() => say(sentence.ko)}>
              <Icon name="volume-2" />
            </button>
            <div className="min-w-0">
              <p lang="ko" className="kr-sent">
                {marked(sentence.ko, sentence.mark)}
              </p>
              <div className="flex items-center gap-1.5">
                <span>{sentence.zh}</span>
                <InfoTip label="例句來源">{sourceNote(sentence)}</InfoTip>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
