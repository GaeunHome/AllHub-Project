"use client";

import Link from "next/link";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { groupDigits } from "@/core/number";
import { EmptyState } from "@/core/ui/empty-state";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { useToast } from "@/core/ui/toast";
import { withToast } from "@/core/ui/toast-queue";
import { VOCAB_LOADERS } from "../../../lib/content/vocab/loaders";
import { exampleSource, LEVEL_LABELS, type VocabEntry, type VocabLevel } from "../../../lib/vocab";
import type { WordCard } from "../../../service/words";
import { setWordKnownAction } from "../../actions";
import { useKoreanVoice, type KoreanVoice } from "../../speech";
import { filterWords, pageOf, WORD_FILTERS, withKnown, wordStatus, type WordFilter } from "../../word-library-view";
import { SpeakButton, useSay } from "../speak-button";

// 換頁時清單開頭可能捲到導覽列底下 跟 scroll-padding-top 一樣留 6rem
const HEADER_PX = 96;

/** 右邊的印章寫詞性的第一個字 跟字卡一樣 */
const sealOf = (pos: string) => [...pos][0] ?? "";

const levelHref = (level: VocabLevel, first: VocabLevel) => (level === first ? "/korean/words" : `/korean/words?level=${level.toLowerCase()}`);

/** 這一級的詞庫檔 每個檔是獨立的 chunk 照學習的先後接起來 */
async function loadLevel(files: readonly string[]): Promise<VocabEntry[]> {
  const chunks = await Promise.all(files.map((file) => VOCAB_LOADERS[file]?.() ?? Promise.reject(new Error(file))));
  return chunks.flat();
}

type KnownChange = { id: string; known: boolean; at: Date };

const EMPTY_TITLES: Record<WordFilter, string> = {
  all: "這一級還沒有單字",
  new: "這一級的單字都學過了",
  learning: "這一級還沒有學習中的單字",
  known: "這一級還沒有標成已經會了的單字",
};

/**
 * 搜尋 篩選與分頁都在瀏覽器裡做 換等級時搜尋與篩選留著
 * 已經會了先換好畫面再等伺服器 伺服器重算的頁面回來時換成真的
 */
export function WordLibrary({ level, levels, files, cards, today }: { level: VocabLevel; levels: readonly VocabLevel[]; files: string[]; cards: WordCard[]; today: string }) {
  const toast = useToast();
  const voice = useKoreanVoice();
  const filesKey = files.join(",");
  const [loaded, setLoaded] = useState<{ key: string; entries: VocabEntry[] } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<WordFilter>("all");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  // 換等級時回到第一頁 搜尋與篩選在改的地方自己回到第一頁
  const [shownLevel, setShownLevel] = useState(level);
  if (shownLevel !== level) {
    setShownLevel(level);
    setPage(1);
    setOpenId(null);
  }
  const [shown, applyKnown] = useOptimistic(cards, (state: WordCard[], change: KnownChange) => withKnown(state, change.id, change.known, change.at));
  const [, startTransition] = useTransition();
  const top = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    loadLevel(filesKey.split(",")).then(
      (entries) => {
        if (active) setLoaded({ key: filesKey, entries });
      },
      () => {
        if (active) setFailedKey(filesKey);
      },
    );
    return () => {
      active = false;
    };
  }, [filesKey, attempt]);

  const entries = loaded?.key === filesKey ? loaded.entries : null;
  const cardMap = useMemo(() => new Map(shown.map((card) => [card.card, card])), [shown]);
  const matched = useMemo(() => (entries ? filterWords(entries, cardMap, { query, filter }) : []), [entries, cardMap, query, filter]);
  const view = pageOf(matched, page);

  const goTo = (next: number) => {
    if (next < 1 || next > view.pages || next === view.page) return;
    setPage(next);
    if (top.current && top.current.getBoundingClientRect().top < HEADER_PX) top.current.scrollIntoView({ block: "start" });
  };

  const search = (value: string) => {
    setQuery(value);
    setPage(1);
  };

  const pickFilter = (value: WordFilter) => {
    setFilter(value);
    setPage(1);
  };

  const toggle = (id: string, known: boolean) => {
    const data = new FormData();
    data.set("card", id);
    data.set("known", String(known));
    const at = new Date();
    startTransition(async () => {
      applyKnown({ id, known, at });
      await withToast(toast, setWordKnownAction)({}, data);
    });
  };

  const retry = () => {
    setFailedKey(null);
    setAttempt((n) => n + 1);
  };

  const filtering = query.trim() !== "" || filter !== "all";
  let body;
  if (!entries && failedKey === filesKey) {
    body = (
      <EmptyState
        compact
        icon="circle-alert"
        title="詞庫暫時無法讀取"
        action={
          <button type="button" className="btn-secondary" onClick={retry}>
            重試
          </button>
        }
      />
    );
  } else if (!entries) {
    body = <WordsLoading />;
  } else if (matched.length === 0) {
    const needle = query.trim();
    body = needle ? <EmptyState icon="search" title={`${LEVEL_LABELS[level]}沒有「${needle}」`} hint="換個寫法或換一級找找看" /> : <EmptyState icon="bookmark" title={EMPTY_TITLES[filter]} />;
  } else {
    body = (
      <>
        <ul className="card-list" aria-label={`${LEVEL_LABELS[level]}的單字`}>
          {view.items.map((entry) => (
            <WordRow key={entry.id} entry={entry} card={cardMap.get(entry.id)} today={today} open={openId === entry.id} voice={voice} onOpen={() => setOpenId((id) => (id === entry.id ? null : entry.id))} onToggle={toggle} />
          ))}
        </ul>
        <nav aria-label="單字的頁數" className="kr-lib-paging">
          <span className="font-semibold tabular-nums">
            {view.pages > 1 ? `第 ${groupDigits(view.from)}–${groupDigits(view.to)} 個（共 ${groupDigits(view.total)} 個）` : `共 ${groupDigits(view.total)} 個`}
          </span>
          {view.pages > 1 && (
            <div className="button-row">
              {/* aria-disabled 不用 disabled 按到頭時焦點才不會掉到 body */}
              <button type="button" aria-disabled={view.page === 1} onClick={() => goTo(view.page - 1)} className="btn-secondary">
                <Icon name="chevron-left" className="size-4" />
                上一頁
              </button>
              <button type="button" aria-disabled={view.page === view.pages} onClick={() => goTo(view.page + 1)} className="btn-secondary">
                下一頁
                <Icon name="chevron-right" className="size-4" />
              </button>
            </div>
          )}
        </nav>
      </>
    );
  }

  return (
    <section ref={top} aria-label="單字清單" className="card stack">
      <div className="kr-lib-tools">
        <div className="relative min-w-0 flex-1 basis-60">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(event) => search(event.target.value)} autoComplete="off" enterKeyHint="search" aria-label="搜尋單字" placeholder="搜尋韓文或中文，例如 날씨、天氣" className="input pl-10" />
        </div>
        <nav aria-label="等級" className="kr-tabs">
          <div className="segmented">
            {levels.map((item) => (
              <Link key={item} href={levelHref(item, levels[0])} replace scroll={false} aria-current={item === level ? "page" : undefined} className="segmented-option">
                {LEVEL_LABELS[item]}
              </Link>
            ))}
          </div>
        </nav>
      </div>
      <div role="group" aria-label="篩選狀態" className="segmented self-start">
        {WORD_FILTERS.map((option) => (
          <button key={option.id} type="button" aria-pressed={option.id === filter} onClick={() => pickFilter(option.id)} className="segmented-option">
            {option.label}
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">
        {entries && filtering ? `找到 ${matched.length} 個` : ""}
      </p>
      {body}
    </section>
  );
}

/** 點一列展開例句與念念看 右邊的狀態與已經會了在展開的按鈕外面 */
function WordRow({ entry, card, today, open, voice, onOpen, onToggle }: { entry: VocabEntry; card: WordCard | undefined; today: string; open: boolean; voice: KoreanVoice; onOpen: () => void; onToggle: (id: string, known: boolean) => void }) {
  const say = useSay(voice);
  const known = card?.known ?? false;
  const detailId = `kr-lib-${entry.id.replace(":", "-")}`;
  return (
    <li className="kr-lib-row" data-open={open ? "" : undefined}>
      <div className="kr-lib-head card-row">
        <button type="button" className="kr-lib-open" aria-expanded={open} aria-controls={open ? detailId : undefined} onClick={onOpen}>
          <span className="kr-lib-line">
            <span lang="ko" className="kr-lib-ko">
              {entry.ko}
            </span>
            <span lang="ko" className="kr-lib-pron">
              [{entry.pron}]
            </span>
            <span aria-hidden="true" className="kr-lib-pos" title={entry.pos}>
              {sealOf(entry.pos)}
            </span>
            <span className="sr-only">{entry.pos}</span>
          </span>
          <span className="kr-lib-zh">{entry.zh}</span>
        </button>
        <div className="kr-lib-side">
          <span className="kr-lib-status" data-known={known ? "" : undefined}>
            {wordStatus(card, today)}
          </span>
          <button type="button" aria-pressed={known} aria-label={`${entry.ko} 已經會了`} onClick={() => onToggle(entry.id, !known)} className="btn-secondary btn-sm kr-known">
            {known && <Icon name="check" className="size-4" />}
            已經會了
          </button>
        </div>
      </div>
      {open && (
        <div id={detailId} className="kr-lib-detail card-row">
          {entry.ex && (
            <div className="kr-example">
              <SpeakButton text={entry.ex.ko} voice={voice} label="念例句" />
              <div className="flex min-w-0 flex-col gap-1">
                <p lang="ko" className="kr-example-ko">
                  {entry.ex.ko}
                </p>
                <p className="text-ink">{entry.ex.zh}</p>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="btn-secondary" onClick={() => say(entry.ko)}>
              <Icon name="volume-2" className="size-4" />
              念念看
            </button>
            {entry.ex && (
              <p className="flex items-center gap-1 text-sm font-semibold text-ink">
                例句來源
                <InfoTip label="例句來源">{exampleSource(entry.ex)}</InfoTip>
              </p>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function WordsLoading() {
  return (
    <LoadingState label="載入單字…" className="stack gap-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </LoadingState>
  );
}
