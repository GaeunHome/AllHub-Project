"use client";

import { useRef, useState } from "react";
import { FOCUS_FRAME, keepFocusInFrame } from "@/core/ui/focus-frame";
import { FormMessage } from "@/core/ui/form-message";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { useToast } from "@/core/ui/toast";
import { krdictSearchUrl, subtitleWords, type AddStatus, type LookupEntry, type LookupResponse } from "../../lib/word-lookup";

// 查單字 暫停後列出這一句的詞 點一個詞問韓文學習的詞庫 可以加進單字複習
// 模組之間不 import 只經韓文學習自己的 API 權限由那邊的 Route Handler 檢查

type Lookup = { word: string } & ({ status: "loading" } | { status: "done"; entries: LookupEntry[] } | { status: "failed" });

/** 加進單字複習的按鈕 idle 是還沒按 adding 是送出中 */
export type AddState = "idle" | "adding" | AddStatus;

async function readJson<T>(response: Response | null): Promise<T | null> {
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as T | null;
}

/** line 是按下查單字時那一句的韓文 空的是那個時間點沒有字幕 */
export function WordLookup({ id, line }: { id?: string; line: string }) {
  const words = subtitleWords(line);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [adds, setAdds] = useState<Record<string, AddState>>({});
  // 連點好幾個詞時只顯示最後一個的結果
  const latest = useRef(0);
  const toast = useToast();

  const choose = async (word: string) => {
    const request = ++latest.current;
    setLookup({ word, status: "loading" });
    const response = await fetch(`/api/korean/lookup?q=${encodeURIComponent(word)}`, { headers: { Accept: "application/json" } }).catch(() => null);
    const data = await readJson<LookupResponse>(response);
    if (request !== latest.current) return;
    setLookup(data ? { word, status: "done", entries: data.entries } : { word, status: "failed" });
  };

  const add = async (entry: LookupEntry) => {
    setAdds((current) => ({ ...current, [entry.id]: "adding" }));
    const response = await fetch("/api/korean/cards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ card: entry.id }) }).catch(() => null);
    const status = (await readJson<{ status?: AddStatus }>(response))?.status;
    const done = status === "added" || status === "exists" ? status : null;
    setAdds((current) => ({ ...current, [entry.id]: done ?? "idle" }));
    if (done === "added") toast.success("已加進單字複習", entry.ko);
    else if (done === "exists") toast.success("已經在複習裡", entry.ko);
    else toast.error("加進單字複習失敗，請稍後再試");
  };

  return (
    <section id={id} aria-label="查單字" className="yt-lookup">
      <div className="flex items-center gap-1">
        <h2 className="font-semibold">查單字</h2>
        <InfoTip label="查單字的說明">點一個詞查韓文學習的詞庫 會先去掉助詞與語尾 變化多的詞可能查不到</InfoTip>
      </div>
      {words.length === 0 ? (
        <p>這個時間點沒有韓文字幕，播放到有字幕的地方再按一次。</p>
      ) : (
        <div lang="ko" className="yt-lookup-words">
          {words.map((word) => (
            <button key={word} type="button" aria-pressed={lookup?.word === word} onClick={() => void choose(word)} className="yt-word">
              {word}
            </button>
          ))}
        </div>
      )}
      {lookup?.status === "loading" && (
        <p role="status" className="flex items-center gap-2">
          <Icon name="loader-circle" className="size-4 motion-safe:animate-spin" />
          查詢中…
        </p>
      )}
      {lookup?.status === "failed" && <FormMessage tone="error">查詢失敗，請稍後再試</FormMessage>}
      {lookup?.status === "done" &&
        (lookup.entries.length === 0 ? (
          <NotInVocab word={lookup.word} />
        ) : (
          lookup.entries.map((entry) => <WordEntryCard key={entry.id} entry={entry} state={adds[entry.id] ?? "idle"} onAdd={() => void add(entry)} />)
        ))}
    </section>
  );
}

/** 原形 發音 詞性 等級 中文與例句 跟韓文學習的字卡一樣 例句來源寫在 i 圓圈 */
export function WordEntryCard({ entry, state, onAdd }: { entry: LookupEntry; state: AddState; onAdd: () => void }) {
  const inReview = entry.inReview || state === "exists";
  return (
    <div {...FOCUS_FRAME} className="yt-word-card">
      <div className="yt-word-head">
        <span lang="ko" className="yt-word-headword">
          {entry.ko}
        </span>
        <span className="yt-word-meta">
          <span lang="ko">[{entry.pron}]</span>
          <span>{entry.pos}</span>
          <span>{entry.level}</span>
        </span>
      </div>
      {state === "added" || inReview ? (
        <span className="yt-word-status yt-word-action">
          <Icon name="check" className="size-4" />
          {state === "added" ? "已加進複習" : "已經在複習裡"}
        </span>
      ) : (
        <button ref={keepFocusInFrame} type="button" aria-disabled={state === "adding" || undefined} onClick={state === "adding" ? undefined : onAdd} className="yt-pill yt-pill-primary yt-word-action">
          <Icon name={state === "adding" ? "loader-circle" : "plus"} className={state === "adding" ? "size-4 motion-safe:animate-spin" : "size-4"} />
          加進單字複習
        </button>
      )}
      <p className="yt-word-meaning">{entry.zh}</p>
      {entry.example && (
        <div className="yt-word-example">
          <span lang="ko">{entry.example.ko}</span>
          <span>{entry.example.zh}</span>
          <InfoTip label="例句來源">{entry.example.source}</InfoTip>
        </div>
      )}
    </div>
  );
}

/** 詞庫只有初級與中級 對不到時連到韓國語基礎辭典 開新分頁 不帶 opener 與 referrer */
export function NotInVocab({ word }: { word: string }) {
  return (
    <div className="yt-word-card">
      <p className="yt-word-meaning">詞庫裡沒有這個詞</p>
      <a href={krdictSearchUrl(word)} target="_blank" rel="noopener noreferrer" className="yt-word-link">
        在韓國語基礎辭典查「<span lang="ko">{word}</span>」
        <Icon name="external-link" className="size-4" />
      </a>
    </div>
  );
}
