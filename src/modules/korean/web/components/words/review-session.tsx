"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/core/ui/empty-state";
import { Icon } from "@/core/ui/icon";
import { listenPageKeys } from "@/core/ui/popup-layer";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { VOCAB_LOADERS } from "../../../lib/content/vocab/loaders";
import { SYNC_FLUSH_AT } from "../../../lib/rules";
import { NEW_CARD, RATINGS, describeDelay, nextCard, previewDelays, staysInSession, type CardState, type Rating } from "../../../lib/srs";
import type { VocabEntry } from "../../../lib/vocab";
import type { SyncedCard } from "../../../service/sync";
import { addPending, flushPending, readPending, usePendingCount } from "../../pending-answers";
import { useKoreanVoice } from "../../speech";
import { FlashCard } from "./flash-card";

type ReviewPlanProps = { due: SyncedCard[]; fresh: string[]; files: string[] };

type Kind = "new" | "review" | "again";
type Item = { id: string; card: CardState; kind: Kind };

const RATING_LABELS: Record<Rating, string> = { 1: "再一次", 2: "困難", 3: "記得", 4: "簡單" };
const KIND_LABELS: Record<Kind, string> = { new: "新", review: "複習", again: "再一次" };

function initialQueue(plan: ReviewPlanProps, entries: Map<string, VocabEntry>): Item[] {
  const due = plan.due.filter((card) => entries.has(card.card)).map((card): Item => ({ id: card.card, card: { ...card, dueAt: new Date(card.dueAt) }, kind: card.state === 1 ? "review" : "again" }));
  const fresh = plan.fresh.filter((id) => entries.has(id)).map((id): Item => ({ id, card: NEW_CARD, kind: "new" }));
  return [...due, ...fresh];
}

/** 這一輪要用的那幾個詞庫檔 每個檔是獨立的 chunk */
async function loadEntries(files: string[]): Promise<Map<string, VocabEntry>> {
  const chunks = await Promise.all(files.map((file) => VOCAB_LOADERS[file]?.() ?? Promise.reject(new Error(file))));
  return new Map(chunks.flat().map((entry) => [entry.id, entry]));
}

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.closest("button, a, input, textarea, select, [contenteditable]") !== null;

/**
 * 作答先存在這台裝置 一輪結束 按結束 累積 50 題 頁面藏起來時整批送出
 * 學習中的卡在同一輪的最後再出一次 畢業成複習才算這張做完
 */
export function ReviewSession({ userId, plan }: { userId: string; plan: ReviewPlanProps }) {
  const router = useRouter();
  const voice = useKoreanVoice();
  const [entries, setEntries] = useState<Map<string, VocabEntry> | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [queue, setQueue] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const pending = usePendingCount(userId);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const lastAt = useRef(0);

  const load = useCallback(
    () =>
      loadEntries(plan.files)
        .then((map) => {
          const items = initialQueue(plan, map);
          setLoadFailed(false);
          setEntries(map);
          setQueue(items);
          setTotal(items.length);
        })
        .catch(() => setLoadFailed(true)),
    [plan],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(
    async (keepalive = false) => {
      if (readPending(userId).length === 0) return true;
      setSaving("saving");
      const outcome = await flushPending(userId, { keepalive });
      setSaving(outcome.ok ? "saved" : "failed");
      return outcome.ok;
    },
    [userId],
  );

  // 切到別的分頁或關掉時送出 用 keepalive 關掉分頁也送得出去
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void save(true);
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [save]);

  const current = queue[0];
  const delays = useMemo(() => (current ? previewDelays(current.card, new Date()).map(describeDelay) : []), [current]);

  const answer = useCallback(
    (rating: Rating) => {
      if (!current) return;
      // 同一毫秒按兩次時往後推一毫秒 伺服器才不會當成重送
      const at = Math.max(Date.now(), lastAt.current + 1);
      lastAt.current = at;
      const next = nextCard(current.card, rating, new Date(at));
      const count = addPending(userId, { card: current.id, rating, at: new Date(at).toISOString() });
      setAnswered((n) => n + 1);
      const rest = queue.slice(1);
      const again = staysInSession(next);
      const nextQueue = again ? [...rest, { id: current.id, card: next, kind: "again" as const }] : rest;
      if (!again) setDone((n) => n + 1);
      setQueue(nextQueue);
      setFlipped(false);
      if (nextQueue.length === 0 || count >= SYNC_FLUSH_AT) void save();
    },
    [current, queue, save, userId],
  );

  const finish = async () => {
    await save();
    router.push("/korean");
  };

  useEffect(
    () =>
      listenPageKeys((event) => {
        if (!current || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === " " && !flipped && !isTyping(event.target)) {
          event.preventDefault();
          setFlipped(true);
          return;
        }
        const rating = Number(event.key);
        if (flipped && (RATINGS as readonly number[]).includes(rating)) {
          event.preventDefault();
          answer(rating as Rating);
        }
      }),
    [answer, current, flipped],
  );

  const remaining = (kind: Kind) => queue.filter((item) => item.kind === kind).length;

  if (loadFailed) {
    return (
      <section className="card kr-review">
        <EmptyState compact icon="circle-alert" title="詞庫暫時無法讀取" action={
            <button type="button" className="btn-secondary" onClick={() => void load()}>
              重試
            </button>
          } />
      </section>
    );
  }
  if (!entries) return <ReviewSkeleton />;

  const header = (
    <div className="flex items-center gap-3">
      <button type="button" className="btn-ghost btn-sm" onClick={finish}>
        <Icon name="chevron-left" className="size-4" />
        結束
      </button>
      <div className="kr-meter flex-1" role="progressbar" aria-label="這一輪的進度" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <span style={{ width: `${total === 0 ? 100 : Math.round((done / total) * 100)}%` }} />
      </div>
      <span className="text-sm font-semibold tabular-nums">
        {done} / {total}
      </span>
    </div>
  );

  if (!current) {
    return (
      <div className="kr-review">
        {header}
        <section className="card stack items-center text-center">
          <span className="kr-done-mark">
            <Icon name="check" className="size-6" />
          </span>
          <h2 className="kr-heading text-xl">{total === 0 ? "今天沒有要複習的卡" : "這一輪做完了"}</h2>
          {answered > 0 && <p className="text-ink">答了 {answered} 題</p>}
          <p role="status" className="text-ink">
            {saving === "saving" ? "存檔中…" : saving === "failed" ? `${pending} 題還沒存檔，下次打開時會再送一次` : answered > 0 ? "都存好了" : ""}
          </p>
          <div className="button-row justify-center">
            <Link href="/korean" className="btn-primary">
              回到韓文學習
            </Link>
            <Link href="/korean/review?mode=extra" className="btn-secondary">
              再學 5 個新單字
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const entry = entries.get(current.id)!;
  return (
    <div className="kr-review">
      {header}
      <div className="flex flex-wrap items-center gap-2">
        {(["new", "review", "again"] as const).map((kind) => (
          <span key={kind} className="chip tabular-nums">
            {KIND_LABELS[kind]} {remaining(kind)}
          </span>
        ))}
        {pending > 0 && (
          <span className="chip chip-brand ml-auto tabular-nums" role="status">
            {pending} 題待存檔
          </span>
        )}
      </div>
      <FlashCard key={`${current.id}-${answered}`} entry={entry} flipped={flipped} voice={voice} onFlip={() => setFlipped(true)} />
      {flipped && (
        <div className="kr-rate" role="group" aria-label="記得多少">
          {RATINGS.map((rating, i) => (
            <button key={rating} type="button" className="kr-rate-button" data-rating={rating} onClick={() => answer(rating)}>
              {RATING_LABELS[rating]}
              <span>{delays[i]}</span>
              <kbd className="kr-kbd">{rating}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 頁面的 Suspense 也用這個 讀完字卡前後才不會跳一下 */
export function ReviewSkeleton() {
  return (
    <LoadingState label="載入字卡…" className="kr-review">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-80 w-full rounded-[1.25rem]" />
    </LoadingState>
  );
}
