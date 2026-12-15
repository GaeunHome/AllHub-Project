"use client";

import { useId, useState } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { DOUBLE_FINALS, FINALS, INITIALS, MEDIALS, composeSyllable, decomposeSyllable, finalSound, isolatedReading, romanize } from "../../../lib/hangul";
import { useKoreanVoice } from "../../speech";
import { useSay } from "../speak-button";

type Part = "initial" | "medial" | "final";

const PARTS: { id: Part; label: string; options: readonly string[] }[] = [
  { id: "initial", label: "初聲", options: INITIALS },
  { id: "medial", label: "中聲", options: MEDIALS },
  { id: "final", label: "終聲", options: FINALS },
];

/** 選初聲 中聲 終聲組成一個字 換了就念出來 */
export function SyllableBuilder() {
  const say = useSay(useKoreanVoice());
  const [parts, setParts] = useState<Record<Part, string>>({ initial: "ㅎ", medial: "ㅏ", final: "ㄴ" });
  const [active, setActive] = useState<Part>("medial");
  const headingId = useId();
  const result = composeSyllable(parts)!;
  const current = PARTS.find((part) => part.id === active)!;

  const pick = (value: string) => {
    const next = { ...parts, [active]: value };
    setParts(next);
    say(composeSyllable(next)!);
  };

  return (
    <section aria-labelledby={headingId} className="card stack">
      <h2 id={headingId} className="kr-heading flex items-center gap-2 text-lg">
        組一個字
        <InfoTip label="組字的說明">點上面的格子換要選的位置 選了就念出來</InfoTip>
      </h2>
      <div className="kr-builder" lang="ko">
        {PARTS.map((part, i) => (
          <span key={part.id} className="contents">
            {i > 0 && (
              <span aria-hidden="true" className="kr-builder-sign">
                +
              </span>
            )}
            <span className="kr-slot-col">
              <button type="button" className="kr-slot" aria-pressed={part.id === active} aria-label={`${part.label} ${parts[part.id] || "沒有"}`} onClick={() => setActive(part.id)}>
                {parts[part.id]}
              </button>
              {part.label}
            </span>
          </span>
        ))}
        <span aria-hidden="true" className="kr-builder-sign">
          =
        </span>
        <span className="kr-result" aria-live="polite">
          {result}
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <button type="button" className="btn-secondary btn-icon" aria-label={`念 ${result}`} onClick={() => say(result)}>
          <Icon name="volume-2" />
        </button>
        <span>
          念 <b>{romanize(result)}</b>
        </span>
      </div>
      <div role="group" aria-label="要選的位置" className="segmented flex w-full">
        {PARTS.map((part) => (
          <button key={part.id} type="button" aria-pressed={part.id === active} onClick={() => setActive(part.id)} className="segmented-option flex-1">
            {part.label} {part.id === "final" ? part.options.length - 1 : part.options.length}
          </button>
        ))}
      </div>
      <div role="group" aria-label={`選${current.label}`} className="kr-pick-grid" lang="ko">
        {current.options.map((option) => (
          <button key={option || "none"} type="button" aria-pressed={parts[active] === option} onClick={() => pick(option)} className={option ? "kr-pick" : "kr-pick kr-pick-none"}>
            {option || "沒有"}
          </button>
        ))}
      </div>
    </section>
  );
}

function readingNote(text: string): string {
  const syllable = decomposeSyllable(text)!;
  const reading = isolatedReading(text)!;
  const rom = romanize(text);
  if (!syllable.final) return `沒有終聲，念 [${reading}]（${rom}）。`;
  const sound = finalSound(syllable.final);
  if ((DOUBLE_FINALS as readonly string[]).includes(syllable.final)) return `終聲是雙收音 ${syllable.final}，後面沒有接母音時念 [${sound}]，這個字念 [${reading}]（${rom}）。`;
  if (sound !== syllable.final) return `終聲 ${syllable.final} 後面沒有接母音時念 [${sound}]，這個字念 [${reading}]（${rom}）。`;
  return `這個字念 [${reading}]（${rom}）。`;
}

/** 輸入一個字 拆成初聲 中聲 終聲 */
export function SyllableSplitter() {
  const say = useSay(useKoreanVoice());
  const [text, setText] = useState("닭");
  const headingId = useId();
  const inputId = useId();
  const syllable = [...text].map((char) => ({ char, parts: decomposeSyllable(char) })).find((item) => item.parts);
  const shown = syllable && syllable.parts ? [syllable.parts.initial, syllable.parts.medial, syllable.parts.final] : [];

  return (
    <section aria-labelledby={headingId} className="card stack">
      <h2 id={headingId} className="kr-heading text-lg">
        拆開一個字
      </h2>
      <div className="kr-syls" lang="ko">
        <label htmlFor={inputId} className="sr-only">
          輸入一個韓文字
        </label>
        <input id={inputId} className="kr-split-input" value={text} maxLength={4} autoComplete="off" onChange={(event) => setText(event.target.value)} />
        {syllable && (
          <>
            <Icon name="chevron-right" className="size-4" />
            {shown.map((part, i) =>
              part ? (
                <span key={i} className="kr-slot-col">
                  <span className="kr-syl" data-said={i === 2 ? "" : undefined}>
                    {part}
                  </span>
                  {["初聲", "中聲", "終聲"][i]}
                </span>
              ) : null,
            )}
          </>
        )}
      </div>
      {syllable ? (
        <div className="flex items-center gap-2.5">
          <button type="button" className="btn-secondary btn-icon shrink-0" aria-label={`念 ${syllable.char}`} onClick={() => say(syllable.char)}>
            <Icon name="volume-2" />
          </button>
          <p aria-live="polite">{readingNote(syllable.char)}</p>
        </div>
      ) : (
        <p aria-live="polite">輸入一個韓文字，例如 닭。</p>
      )}
    </section>
  );
}
