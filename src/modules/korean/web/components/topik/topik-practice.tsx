"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { BackLink } from "@/core/ui/back-link";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { answerPractice, isRetry, practiceScore, startPractice } from "../../../lib/lesson-rules";
import type { TopikItem } from "../../../lib/topik";
import { SPEAKER_PITCH, shuffled, typeItemId, type TopikType } from "../../../lib/topik-rules";
import { addPendingProgress, flushPending } from "../../pending-answers";
import { SPEECH_RATES, useKoreanVoice, type SpeechRateId } from "../../speech";
import { useSayScript } from "../speak-button";
import { OptionList, QuestionStem, ScriptView, TranslationView, WordChips, typeName } from "./topik-parts";

type TopikPracticeProps = {
  userId: string;
  type: Pick<TopikType, "id" | "section" | "from" | "to" | "tip">;
  items: TopikItem[];
  /** 上一輪的答對率 沒練過是 null */
  last: number | null;
  note: string;
};

type SaveState = "idle" | "saving" | "saved" | "failed";

const linesOf = (item: TopikItem) => (item.script ?? []).map((line) => ({ text: line.ko, pitch: SPEAKER_PITCH[line.who] }));

/** 題目在左邊 對話稿與解題方法在右邊 第一次答錯的題目排到最後再出一次 答對率只看第一次 */
export function TopikPractice({ userId, type, items: initial, last, note }: TopikPracticeProps) {
  const router = useRouter();
  const voice = useKoreanVoice();
  const sayScript = useSayScript(voice);
  const headingId = useId();
  const [items, setItems] = useState(initial);
  const [practice, setPractice] = useState(() => startPractice(initial.length));
  const [chosen, setChosen] = useState<number | null>(null);
  const [rate, setRate] = useState<SpeechRateId>("normal");
  const [saving, setSaving] = useState<SaveState>("idle");
  // 存檔後頁面會重讀 上一輪的答對率留開始時的那一個
  const [previous] = useState(last);
  const speed = SPEECH_RATES.find((option) => option.id === rate)!.rate;
  const index = practice.queue[0];
  const item = index === undefined ? null : items[index];
  const title = typeName(type.id);
  const listening = type.section === "listen";

  const play = (target: TopikItem) => sayScript(linesOf(target), speed);

  const save = async (score: number) => {
    addPendingProgress(userId, { item: typeItemId(type.id), score, at: new Date().toISOString() });
    setSaving("saving");
    const outcome = await flushPending(userId);
    setSaving(outcome.ok ? "saved" : "failed");
    if (outcome.ok) router.refresh();
  };

  const next = () => {
    if (!item || chosen === null) return;
    const after = answerPractice(practice, chosen === item.answer);
    setPractice(after);
    setChosen(null);
    const upcoming = after.queue[0] === undefined ? null : items[after.queue[0]];
    // 按下一題是使用者的動作 瀏覽器才讓它出聲 同一組的第二題已經聽過了
    if (upcoming && listening && upcoming.setId !== item.setId) play(upcoming);
    else voice.stop();
    if (!upcoming) void save(practiceScore(after));
  };

  const restart = () => {
    // 同一組的兩題不拆開 整組一起換位置
    const sets = [...new Set(items.map((entry) => entry.setId))];
    const order = shuffled(sets, Math.random);
    setItems(order.flatMap((set) => items.filter((entry) => entry.setId === set)));
    setPractice(startPractice(items.length));
    setChosen(null);
    setSaving("idle");
  };

  const heading = (
    <div className="stack gap-3">
      <div>
        <BackLink href="/korean/topik">TOPIK I 練習</BackLink>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="kr-heading text-2xl sm:text-3xl">{title}</h1>
        {item && (
          <span className="chip chip-brand tabular-nums">
            {Math.min(practice.firstTry.filter((value) => value !== null).length + 1, items.length)} / {items.length}
          </span>
        )}
        <InfoTip label="題目的來源">{note}</InfoTip>
      </div>
    </div>
  );

  if (!item) {
    const score = practiceScore(practice);
    const right = practice.firstTry.filter((value) => value === true).length;
    return (
      <div className="page-stack gap-6">
        {heading}
        <section aria-labelledby={headingId} className="card stack kr-topik-done">
          <h2 id={headingId} className="kr-heading text-lg">
            練習完成
          </h2>
          <p className="kr-score">答對率 {score}%</p>
          <p className="font-semibold">
            第一次就答對 {right} / {items.length} 題
          </p>
          {previous !== null && <p>上一輪的答對率 {previous}%</p>}
          <p role="status">{saving === "saving" ? "存檔中…" : saving === "failed" ? "還沒存檔，下次打開韓文學習時會再送一次" : saving === "saved" ? "已存檔" : ""}</p>
          <div className="button-row">
            <button type="button" className="btn-secondary" onClick={restart}>
              再練一次
            </button>
            <Link href="/korean/topik" className="btn-primary">
              回到 TOPIK I 練習
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const retry = isRetry(practice);
  const answered = chosen !== null;
  const right = answered && chosen === item.answer;
  return (
    <div className="page-stack gap-6">
      {heading}
      <div className="kr-lesson">
        <section aria-labelledby={headingId} className="card stack">
          <h2 id={headingId} className="sr-only">
            第 {item.no} 題
          </h2>
          {listening && (
            <div className="kr-listen">
              <button type="button" className="kr-big-play" aria-label="聽這段對話" onClick={() => play(item)}>
                <Icon name="play" />
              </button>
              <div className="stack gap-2">
                <div>
                  <b>{item.script && item.script.length > 1 ? "聽一段對話" : "聽一句話"}</b>
                  <p>正式考試會念兩次，這裡可以一直重聽</p>
                </div>
                <div role="group" aria-label="語速" className="segmented">
                  {SPEECH_RATES.map((option) => (
                    <button key={option.id} type="button" aria-pressed={option.id === rate} onClick={() => setRate(option.id)} className="segmented-option">
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          <QuestionStem item={item} />
          <OptionList item={item} chosen={chosen} reveal={answered} onChoose={(choice) => !answered && setChosen(choice)} />
          <div role="status">
            {answered && (
              <p className="kr-feedback" data-wrong={right ? undefined : ""}>
                <b>{right ? "答對了。" : retry ? "答錯了。" : "答錯了，這題等一下會再出一次。"}</b>
                {item.explain}
              </p>
            )}
          </div>
          {answered && (
            <div className="button-row">
              <button type="button" className="btn-primary" onClick={next}>
                {practice.queue.length === 1 && (right || retry) ? "看結果" : "下一題"}
              </button>
            </div>
          )}
        </section>
        <div className="page-stack gap-6">
          {answered && item.script && (
            <section aria-label="對話稿" className="card stack">
              <h2 className="kr-heading text-lg">{item.script.length > 1 ? "對話稿" : "念的句子"}</h2>
              <ScriptView script={item.script} />
              <div className="button-row">
                <button type="button" className="btn-secondary btn-sm" onClick={() => play(item)}>
                  <Icon name="volume-2" className="size-4" />
                  念這段
                </button>
              </div>
            </section>
          )}
          {answered && item.passage && (
            <section aria-label="中文翻譯" className="card stack">
              <h2 className="kr-heading text-lg">中文翻譯</h2>
              <TranslationView item={item} />
            </section>
          )}
          <section aria-label="這一題型" className="card stack">
            <h2 className="kr-heading text-lg">這一題型</h2>
            <p className="kr-topik-tip">
              正式考卷的第 {type.from}–{type.to} 題。{type.tip}
            </p>
            {item.words && <WordChips words={item.words} />}
          </section>
        </div>
      </div>
    </div>
  );
}
