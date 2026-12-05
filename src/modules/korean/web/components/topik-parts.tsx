import { Fragment, type ReactNode } from "react";
import { Icon } from "@/core/ui/icon";
import type { TopikItem } from "../../lib/topik";
import { SECTION_LABELS, SPEAKER_LABELS, TOPIK_BLANK, findTopikType, type ScriptLine, type TopikPassage } from "../../lib/topik-rules";
import { TopikPictureView } from "./topik-picture";

// TOPIK 練習 模擬考與成績頁共用的題目畫面 沒有狀態 由外面的 client 元件給答案與按下去要做的事

/** 科目加題型的名稱 例如聽力的在哪裡 */
export const typeName = (type: TopikItem["type"]) => {
  const found = findTopikType(type);
  return found ? `${SECTION_LABELS[found.section]}：${found.name}` : type;
};

/** 括號照考卷畫成空格 報讀器念空格 */
function withBlanks(text: string): ReactNode {
  const parts = text.split(TOPIK_BLANK);
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && (
        <span className="kr-topik-blank">
          <span className="sr-only">空格</span>
        </span>
      )}
    </Fragment>
  ));
}

/** 公告與廣告照考卷框起來 訊息畫成手機的對話框 其他是一段短文 */
export function PassageView({ passage }: { passage: TopikPassage }) {
  if (passage.form === "notice")
    return (
      <div className="kr-topik-notice" lang="ko">
        {passage.title && <p className="kr-topik-notice-title">{passage.title}</p>}
        {passage.ko.map((line, i) => (
          <p key={i}>{withBlanks(line)}</p>
        ))}
      </div>
    );
  if (passage.form === "message")
    return (
      <div className="kr-topik-message" lang="ko">
        {passage.title && (
          <p className="kr-topik-message-from">
            <Icon name="message-circle" className="size-4" />
            {passage.title}
          </p>
        )}
        {passage.ko.map((line, i) => (
          <p key={i}>{withBlanks(line)}</p>
        ))}
      </div>
    );
  return (
    <div className="kr-topik-text" lang="ko">
      {passage.ko.map((line, i) => (
        <p key={i}>{withBlanks(line)}</p>
      ))}
    </div>
  );
}

/** 短文的中文 作答後才看 公告與訊息的標題在最上面 */
function PassageZh({ passage }: { passage: TopikPassage }) {
  return (
    <div className="stack gap-1.5">
      {passage.titleZh && <p className="font-semibold">{passage.titleZh}</p>}
      {passage.zh.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}

/** 對話稿 說話的人 韓文與中文 */
export function ScriptView({ script }: { script: readonly ScriptLine[] }) {
  return (
    <div className="kr-topik-script">
      {script.map((line, i) => (
        <div key={i} className="kr-topik-line">
          <span className="kr-topik-who">{SPEAKER_LABELS[line.who]}</span>
          <div className="min-w-0">
            <p lang="ko" className="kr-topik-line-ko">
              {line.ko}
            </p>
            <p>{line.zh}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** 考卷上的韓文題目 下面是中文 */
export function AskLine({ item }: { item: Pick<TopikItem, "ask" | "askZh"> }) {
  return (
    <div className="stack gap-0.5">
      <p lang="ko" className="kr-topik-ask">
        {withBlanks(item.ask)}
      </p>
      <p>{item.askZh}</p>
    </div>
  );
}

/** 題目與短文 閱讀照考卷先寫題目再放短文 長文與聽力是看完或聽完才問 第 57 58 題的說明在句子前面 */
export function QuestionStem({ item }: { item: Pick<TopikItem, "ask" | "askZh" | "quote" | "passage" | "ownPassage" | "section" | "type"> }) {
  const askFirst = item.section === "read" && (findTopikType(item.type)?.ask !== null || item.ownPassage === true);
  const ask = (
    <>
      <AskLine item={item} />
      {item.quote && (
        <p lang="ko" className="kr-topik-quote">
          {item.quote}
        </p>
      )}
    </>
  );
  return (
    <>
      {askFirst && ask}
      {item.passage && <PassageView passage={item.passage} />}
      {!askFirst && ask}
    </>
  );
}

/** 短文與框起來的句子的中文 作答後才看 */
export function TranslationView({ item }: { item: Pick<TopikItem, "passage" | "quote" | "quoteZh"> }) {
  return (
    <div className="stack gap-3">
      {item.passage && <PassageZh passage={item.passage} />}
      {item.quote && item.quoteZh && (
        <p>
          <span lang="ko">{item.quote}</span>：{item.quoteZh}
        </p>
      )}
    </div>
  );
}

/** 短的選項兩欄 句子一欄 看圖題是四張圖 */
const shortOptions = (options: readonly string[]) => options.every((option) => [...option].length <= 10);

type OptionListProps = {
  item: Pick<TopikItem, "options" | "pictures" | "answer">;
  /** 選了第幾個 1 到 4 還沒選是 null */
  chosen: number | null;
  /** 顯示對錯 模擬考作答中不顯示 */
  reveal: boolean;
  onChoose?: (choice: number) => void;
};

export function OptionList({ item, chosen, reveal, onChoose }: OptionListProps) {
  const pictures = item.pictures;
  const options = pictures ?? item.options ?? [];
  const layout = pictures ? "pictures" : shortOptions(item.options ?? []) ? "short" : "long";
  return (
    <div role="group" aria-label="選項" className="kr-topik-options" data-layout={layout}>
      {options.map((option, i) => {
        const choice = i + 1;
        const result = !reveal ? undefined : choice === item.answer ? "right" : choice === chosen ? "wrong" : undefined;
        return (
          // 答完不停用 停用的樣子會把對錯的顏色變淡 改成不理會再按
          <button key={i} type="button" className="kr-topik-option" data-result={result} aria-pressed={choice === chosen} onClick={() => onChoose?.(choice)}>
            <span className="kr-topik-mark">
              {result === "right" ? <Icon name="check" className="size-3.5" /> : result === "wrong" ? <Icon name="x" className="size-3.5" /> : choice}
              {result && <span className="sr-only">{`${choice} ${result === "right" ? "正確答案" : "選錯的"}`}</span>}
            </span>
            {typeof option === "string" ? (
              <span lang="ko" className="kr-topik-option-text">
                {option}
              </span>
            ) : (
              <TopikPictureView picture={option} className="kr-topik-option-pic" />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** 這一組的生詞 */
export function WordChips({ words }: { words: NonNullable<TopikItem["words"]> }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="生詞">
      {words.map((word) => (
        <li key={word.ko} className="chip">
          <span lang="ko">{word.ko}</span> {word.zh}
        </li>
      ))}
    </ul>
  );
}
