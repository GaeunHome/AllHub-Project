"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/core/ui/back-link";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { SELF_RATINGS, shadowItemId, shadowScore, type SelfScore } from "../../../lib/shadowing-rules";
import { addPendingProgress, flushPending } from "../../pending-answers";
import { useLocalRecognition } from "../../recognition";
import { useKoreanVoice, type SpeechRateId } from "../../speech";
import { RecognitionSwitch } from "./shadow-recognition";
import { SentenceStep, type ShadowSentenceView } from "./shadow-sentence";
import { useSay } from "../speak-button";

type ShadowPlayerProps = {
  userId: string;
  set: { id: string; no: number; title: string; sentences: ShadowSentenceView[] };
  /** 照順序的下一組 最後一組是 null */
  next: { id: string; no: number; title: string } | null;
  /** 標題旁 i 圓圈的說明 */
  note: string;
};

type SaveState = "idle" | "saving" | "saved" | "failed";

/** 一次一句 聽示範 錄自己的聲音 重播比對 自己評 每句都評完才存檔 */
export function ShadowPlayer({ userId, set, next, note }: ShadowPlayerProps) {
  const router = useRouter();
  const say = useSay(useKoreanVoice());
  const recognition = useLocalRecognition();
  const [index, setIndex] = useState(0);
  const [ratings, setRatings] = useState<(SelfScore | null)[]>(() => set.sentences.map(() => null));
  const [rate, setRate] = useState<SpeechRateId>("normal");
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState<SaveState>("idle");
  const total = set.sentences.length;

  const save = async (scores: SelfScore[]) => {
    addPendingProgress(userId, { item: shadowItemId(set.id), score: shadowScore(scores), at: new Date().toISOString() });
    setSaving("saving");
    const outcome = await flushPending(userId);
    setSaving(outcome.ok ? "saved" : "failed");
    if (outcome.ok) router.refresh();
  };

  const goNext = () => {
    if (index + 1 < total) {
      setIndex(index + 1);
      return;
    }
    setDone(true);
    void save(ratings.map((rating) => rating ?? 0));
  };

  const restart = () => {
    setIndex(0);
    setRatings(set.sentences.map(() => null));
    setDone(false);
    setSaving("idle");
  };

  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean">韓文學習</BackLink>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="kr-heading text-2xl sm:text-3xl">
              跟讀 第 {set.no} 組 {set.title}
            </h1>
            <InfoTip label="這一組的內容">{note}</InfoTip>
          </div>
          {!done && (
            <div className="flex items-center gap-2.5 font-semibold tabular-nums">
              <span aria-hidden="true" className="kr-shadow-progress">
                {set.sentences.map((sentence, i) => (
                  <span key={sentence.ko} data-done={i < index ? "" : undefined} data-now={i === index ? "" : undefined} />
                ))}
              </span>
              第 {index + 1} 句，共 {total} 句
            </div>
          )}
        </div>
      </div>
      {/* 站長選的樣稿 主卡照聽錄比對自評由上往下 右欄是這一組的句子與錄音的設定 手機上右欄排到下面 */}
      <div className="kr-shadow">
        {done ? (
          <Finished setNo={set.no} ratings={ratings} saving={saving} next={next} onRestart={restart} />
        ) : (
          <SentenceStep
            // 換句時整個重來 錄音與辨識的結果跟著卸載清掉
            key={index}
            sentence={set.sentences[index]}
            last={index + 1 === total}
            focusOnMount={index > 0}
            rate={rate}
            onRate={setRate}
            say={say}
            recognition={recognition}
            rating={ratings[index]}
            onRating={(score) => setRatings(ratings.map((rating, i) => (i === index ? score : rating)))}
            onNext={goNext}
          />
        )}
        <aside aria-label="這一組" className="page-stack gap-6">
          <section aria-labelledby="kr-shadow-list" className="card stack">
            <h2 id="kr-shadow-list" className="kr-heading text-lg">
              這一組的句子
            </h2>
            <ol className="kr-shadow-list">
              {set.sentences.map((sentence, i) => (
                <li key={sentence.ko} data-done={done || i < index ? "" : undefined} data-now={!done && i === index ? "" : undefined} aria-current={!done && i === index ? "step" : undefined}>
                  <span aria-hidden="true" className="kr-lesson-no">
                    {i + 1}
                  </span>
                  <span lang="ko" className="kr-display truncate">
                    {sentence.ko}
                  </span>
                  {(done || i < index) && <Icon name="check" className="kr-lesson-mark size-4" />}
                </li>
              ))}
            </ol>
          </section>
          <section aria-label="錄音與辨識" className="card stack">
            <RecognitionSwitch recognition={recognition} />
            <p className="kr-privacy">
              <Icon name="shield-check" className="size-4 shrink-0" />
              錄音只留在這個分頁，不上傳也不存檔，換句就清掉。
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

const SAVE_TEXT: Record<SaveState, string> = { idle: "", saving: "存檔中…", saved: "已存檔", failed: "還沒存檔，下次打開韓文學習時會再送一次" };

function Finished({ setNo, ratings, saving, next, onRestart }: { setNo: number; ratings: (SelfScore | null)[]; saving: SaveState; next: ShadowPlayerProps["next"]; onRestart: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // 最後一句的看結果按鈕不見了 焦點移到結果的標題
  useEffect(() => headingRef.current?.focus(), []);
  const count = (score: SelfScore) => ratings.filter((rating) => rating === score).length;
  return (
    <section aria-labelledby="kr-shadow-done" className="card stack">
      <h2 id="kr-shadow-done" ref={headingRef} tabIndex={-1} className="kr-heading text-lg">
        練完第 {setNo} 組
      </h2>
      <div className="kr-today">
        {[...SELF_RATINGS].reverse().map((option) => (
          <div key={option.score} className="kr-today-cell">
            <b>{count(option.score)}</b>
            <span>{option.label}</span>
          </div>
        ))}
      </div>
      <p role="status">{SAVE_TEXT[saving]}</p>
      <div className="button-row">
        <button type="button" className="btn-secondary" onClick={onRestart}>
          這組再練一次
        </button>
        {next && (
          <Link href={`/korean/shadowing?set=${next.id}`} className="btn-primary">
            下一組：{next.title}
          </Link>
        )}
        <Link href="/korean" className={next ? "btn-secondary" : "btn-primary"}>
          回到韓文學習
        </Link>
      </div>
    </section>
  );
}
