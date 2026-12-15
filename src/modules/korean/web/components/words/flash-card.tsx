"use client";

import { InfoTip } from "@/core/ui/info-tip";
import { exampleSource, type VocabEntry } from "../../../lib/vocab";
import type { KoreanVoice } from "../../speech";
import { SpeakButton } from "../speak-button";

/** 右上角的印章寫詞性的第一個字 名詞是名 動詞是動 */
const sealOf = (pos: string) => [...pos][0] ?? "";

/** 正面只有韓文與發音按鈕 點卡片或看答案翻面 背面是意思 發音 詞性與例句 */
export function FlashCard({ entry, flipped, voice, onFlip }: { entry: VocabEntry; flipped: boolean; voice: KoreanVoice; onFlip: () => void }) {
  return (
    <article
      aria-label={flipped ? `${entry.ko} 的答案` : entry.ko}
      className="kr-card"
      onClick={() => {
        if (!flipped) onFlip();
      }}
    >
      <span aria-hidden="true" className="kr-seal">
        {sealOf(entry.pos)}
      </span>
      <div className="kr-card-center">
        <p lang="ko" className="kr-word">
          {entry.ko}
        </p>
        {flipped ? (
          <>
            <p className="kr-meaning">{entry.zh}</p>
            <p className="kr-pron">
              <SpeakButton text={entry.ko} voice={voice} />
              <span lang="ko" className="kr-display">
                [{entry.pron}]
              </span>
              {entry.hanja && entry.hanja !== entry.zh && <span className="kr-hanja">{entry.hanja}</span>}
              <span className="chip">{entry.pos}</span>
            </p>
          </>
        ) : (
          <SpeakButton text={entry.ko} voice={voice} />
        )}
      </div>
      {flipped && entry.ex && (
        <div className="stack gap-2">
          <div className="kr-example">
            <SpeakButton text={entry.ex.ko} voice={voice} label="念例句" />
            <div className="flex min-w-0 flex-col gap-1">
              <p lang="ko" className="kr-example-ko">
                {entry.ex.ko}
              </p>
              <p className="text-ink">{entry.ex.zh}</p>
            </div>
          </div>
          <p className="flex items-center justify-end gap-1 text-sm font-semibold text-ink">
            例句來源
            <InfoTip label="例句來源">{exampleSource(entry.ex)}</InfoTip>
          </p>
        </div>
      )}
      {!flipped && (
        <button
          type="button"
          className="btn-primary w-full"
          onClick={(event) => {
            event.stopPropagation();
            onFlip();
          }}
        >
          看答案
          <kbd className="kr-kbd">空白鍵</kbd>
        </button>
      )}
    </article>
  );
}
