"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { BackLink } from "@/core/ui/back-link";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { BLANK, answerPractice, isCorrect, isPassed, isRetry, lessonItemId, practiceScore, startPractice, type GrammarSentence, type Lesson, type LessonTable, type QuizKind, type QuizQuestion, type SayCell } from "../../lib/lesson-rules";
import { addPendingProgress, flushPending } from "../pending-answers";
import { useKoreanVoice } from "../speech";
import { useSay } from "./speak-button";

export type LessonPlayerProps = {
  userId: string;
  lesson: Omit<Lesson, "quiz" | "review">;
  questions: QuizQuestion[];
  /** 這一課之前的最高分 沒上過是 null */
  best: number | null;
  /** 標題旁 i 圓圈的說明 */
  note: string;
};

/** 慢速是給聽不清楚時用的 平常的語速跟字卡一樣 */
const RATES = [
  { id: "slow", label: "0.75 倍", rate: 0.7 },
  { id: "normal", label: "1 倍", rate: 0.9 },
] as const;

type Say = (text: string, rate?: number) => void;

/** 說明在左邊 練習在右邊 手機上說明在上面 */
export function LessonPlayer({ userId, lesson, questions, best, note }: LessonPlayerProps) {
  const say = useSay(useKoreanVoice());
  const headingId = useId();
  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean">韓文學習</BackLink>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="kr-heading text-2xl sm:text-3xl">
            {lesson.ko && (
              <span lang="ko" className="kr-display">
                {lesson.ko}{" "}
              </span>
            )}
            {lesson.title}
          </h1>
          <InfoTip label="這一課的內容">{note}</InfoTip>
          {best !== null && <span className="chip chip-brand tabular-nums">最高 {best} 分</span>}
        </div>
      </div>
      <div className="kr-lesson">
        <div className="page-stack gap-6">
          <section aria-labelledby={headingId} className="card stack">
            <h2 id={headingId} className="kr-heading text-lg">
              {lesson.heading}
            </h2>
            {lesson.body.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {lesson.demo && <RuleDemoRow demo={lesson.demo} />}
            {lesson.table && <LessonTableView table={lesson.table} say={say} />}
          </section>
          {lesson.examples && <Examples examples={lesson.examples} say={say} />}
          {lesson.sentences && <Sentences sentences={lesson.sentences} say={say} />}
        </div>
        <Practice key={questions.map((question) => question.key + question.answer).join()} userId={userId} lessonId={lesson.id} questions={questions} best={best} say={say} />
      </div>
    </div>
  );
}

function RuleDemoRow({ demo }: { demo: NonNullable<Lesson["demo"]> }) {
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
function LessonTableView({ table, say }: { table: LessonTable; say: Say }) {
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

function Examples({ examples, say }: { examples: NonNullable<Lesson["examples"]>; say: Say }) {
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

const sentenceSource = (sentence: GrammarSentence) => (sentence.src === "ai" ? "例句由 AI 撰寫" : `Tatoeba 第 ${sentence.src.slice("tatoeba:".length)} 句 作者 ${sentence.by} 中文由 AI 翻譯`);

function Sentences({ sentences, say }: { sentences: GrammarSentence[]; say: Say }) {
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
                <InfoTip label="例句來源">{sentenceSource(sentence)}</InfoTip>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const KIND_LABELS: Record<QuizKind, string> = { listen: "聽音選字", pron: "怎麼念", choice: "選擇題", fill: "填空", order: "排序" };

/** 排序 點下面的詞塊排到上面 點上面的拿回來 排完按檢查 */
function OrderBoard({ question, chosen, onCheck }: { question: QuizQuestion; chosen: string | null; onCheck: (sentence: string) => void }) {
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
function FillSentence({ question, chosen }: { question: QuizQuestion; chosen: string | null }) {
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

type SaveState = "idle" | "saving" | "saved" | "failed";

/** 第一次答錯的題目排到最後再出一次 分數只看第一次 做完存在這台裝置再送出 */
function Practice({ userId, lessonId, questions, best, say }: { userId: string; lessonId: string; questions: QuizQuestion[]; best: number | null; say: Say }) {
  const router = useRouter();
  const headingId = useId();
  const [practice, setPractice] = useState(() => startPractice(questions.length));
  const [chosen, setChosen] = useState<string | null>(null);
  const [rate, setRate] = useState<(typeof RATES)[number]["id"]>("normal");
  const [saving, setSaving] = useState<SaveState>("idle");
  const speed = RATES.find((option) => option.id === rate)!.rate;
  const index = practice.queue[0];
  const question = index === undefined ? null : questions[index];

  const save = async (score: number) => {
    addPendingProgress(userId, { item: lessonItemId(lessonId), score, at: new Date().toISOString() });
    setSaving("saving");
    const outcome = await flushPending(userId);
    setSaving(outcome.ok ? "saved" : "failed");
    if (outcome.ok) router.refresh();
  };

  const next = () => {
    if (!question || chosen === null) return;
    const after = answerPractice(practice, isCorrect(question, chosen));
    setPractice(after);
    setChosen(null);
    const upcoming = after.queue[0] === undefined ? null : questions[after.queue[0]];
    // 按下一題是使用者的動作 瀏覽器才讓它出聲
    if (upcoming?.kind === "listen") say(upcoming.say, speed);
    if (!upcoming) void save(practiceScore(after));
  };

  const restart = () => {
    setPractice(startPractice(questions.length));
    setChosen(null);
    setSaving("idle");
  };

  if (!question) {
    const score = practiceScore(practice);
    return (
      <section aria-labelledby={headingId} className="card stack">
        <h2 id={headingId} className="kr-heading text-lg">
          練習完成
        </h2>
        <p className="kr-score">{score} 分</p>
        <p className="font-semibold">{isPassed(score) ? "完成了，這一課在課程地圖上打勾。" : "80 分就算完成，再練一次吧。"}</p>
        {best !== null && <p>之前最高 {best} 分</p>}
        <p role="status">{saving === "saving" ? "存檔中…" : saving === "failed" ? "還沒存檔，下次打開韓文學習時會再送一次" : saving === "saved" ? "已存檔" : ""}</p>
        <div className="button-row">
          <button type="button" className="btn-secondary" onClick={restart}>
            再練一次
          </button>
          <Link href="/korean" className="btn-primary">
            回到韓文學習
          </Link>
        </div>
      </section>
    );
  }

  const retry = isRetry(practice);
  const firstDone = practice.firstTry.filter((value) => value !== null).length;
  const retryTotal = practice.firstTry.filter((value) => value === false).length;
  const answered = chosen !== null;
  const right = answered && isCorrect(question, chosen);
  const shownAnswered = firstDone + (answered && !retry ? 1 : 0);
  const label = (option: string) => (question.kind === "pron" ? `[${option}]` : option);

  return (
    <section aria-labelledby={headingId} className="card stack">
      <div className="kr-steps" aria-hidden="true">
        {questions.map((item, i) => (
          <span key={item.key} data-on={i < shownAnswered ? "" : undefined} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="kr-heading text-lg tabular-nums">
          {retry ? `再練一次 ${retryTotal - practice.queue.length + 1} / ${retryTotal}` : `練習 ${firstDone + 1} / ${questions.length}`}
        </h2>
        <span className="chip">{KIND_LABELS[question.kind]}</span>
      </div>
      {question.kind === "choice" && <p className="font-semibold">{question.prompt}</p>}
      {question.kind === "fill" && <FillSentence question={question} chosen={chosen} />}
      {question.kind === "order" && <p className="font-semibold">把詞塊排成這句話：{question.zh}</p>}
      {question.kind === "listen" ? (
        <div className="kr-listen">
          <button type="button" className="kr-big-play" aria-label="聽一次" onClick={() => say(question.say, speed)}>
            <Icon name="volume-2" />
          </button>
          <div className="stack gap-2">
            <b>聽一聽，是哪一個？</b>
            <div role="group" aria-label="語速" className="segmented">
              {RATES.map((option) => (
                <button key={option.id} type="button" aria-pressed={option.id === rate} onClick={() => setRate(option.id)} className="segmented-option">
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : question.kind === "pron" ? (
        <div className="stack gap-1">
          <p lang="ko" className="kr-quiz-word">
            {question.ko}
          </p>
          <p className="font-semibold">{question.zh}。這個詞怎麼念？</p>
        </div>
      ) : null}
      {question.kind === "order" ? (
        <OrderBoard key={question.key + practice.queue.length} question={question} chosen={chosen} onCheck={setChosen} />
      ) : (
        <div role="group" aria-label="選項" className={question.kind === "choice" ? "kr-options kr-options-wide" : "kr-options"} lang="ko">
          {question.options.map((option) => {
            const result = !answered ? undefined : option === question.answer ? "right" : option === chosen ? "wrong" : undefined;
            return (
              // 答完不停用 停用的樣子會把對錯的顏色變淡 改成不理會再按
              <button key={option} type="button" className="kr-option" data-result={result} aria-pressed={option === chosen} onClick={() => !answered && setChosen(option)}>
                {result === "right" && <Icon name="check" className="size-4" />}
                {result === "wrong" && <Icon name="x" className="size-4" />}
                {label(option)}
              </button>
            );
          })}
        </div>
      )}
      <div role="status">
        {answered && (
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
      {answered && (
        <div className="button-row">
          {question.kind !== "listen" && (
            <button type="button" className="btn-secondary" onClick={() => say(question.say)}>
              <Icon name="volume-2" className="size-4" />
              念念看
            </button>
          )}
          <button type="button" className="btn-primary" onClick={next}>
            {practice.queue.length === 1 && (right || retry) ? "看結果" : "下一題"}
          </button>
        </div>
      )}
    </section>
  );
}
