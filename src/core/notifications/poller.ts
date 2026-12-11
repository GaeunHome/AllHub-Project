import type { NotificationFeed } from "./types";

export const POLL_VISIBLE_MS = 10_000;
// 背景分頁的計時器本來就會被節流到約一分鐘一次 放慢也省資料庫查詢
export const POLL_HIDDEN_MS = 60_000;

/** 同一個瀏覽器的分頁互相轉送輪詢結果的頻道 */
export const FEED_CHANNEL = "allhub:notifications:feed";

/** 內容一樣時沿用原本的物件 導覽列 鈴鐺與首頁的未讀摘要才不會每 10 秒重畫一次 */
export function keepSameFeed(current: NotificationFeed | null, next: NotificationFeed): NotificationFeed {
  return current !== null && JSON.stringify(current) === JSON.stringify(next) ? current : next;
}

/** viewer 是伺服器說的登入者 分頁之間轉送時靠它認人 */
export type PollResult = { status: "ok"; feed: NotificationFeed; viewer?: string } | { status: "unauthorized" };

/** 轉給其他分頁的輪詢結果 at 是讀到的時間 */
type SharedFeed = { viewer: string; at: number; feed: NotificationFeed };

/** BroadcastChannel 用得到的部分 測試換成替身 */
export type FeedChannel = {
  postMessage(message: SharedFeed): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

/** 沒有 BroadcastChannel 或開不起來的瀏覽器回 null 每個分頁照舊各自輪詢 */
export function openFeedChannel(): (FeedChannel & { close(): void }) | null {
  if (typeof BroadcastChannel !== "function") return null;
  try {
    return new BroadcastChannel(FEED_CHANNEL);
  } catch {
    return null;
  }
}

// 部署後新舊版本的分頁可能同時開著 認不得的訊息不收
function isSharedFeed(data: unknown): data is SharedFeed {
  const message = data as Partial<SharedFeed> | null;
  return typeof message?.viewer === "string" && typeof message.at === "number" && typeof message.feed === "object" && message.feed !== null;
}

type PollerOptions = {
  load: (signal: AbortSignal) => Promise<PollResult>;
  onFeed: (feed: NotificationFeed) => void;
  onUnauthorized?: () => void;
  isHidden: () => boolean;
  /** 同一個瀏覽器的其他分頁 null 時各自輪詢 */
  channel?: FeedChannel | null;
};

type Poller = { refresh(): void; visibilityChanged(): void; stop(): void };

/**
 * 不依賴 React 的輪詢 每次讀完才排下一次 請求不會重疊
 * React 元件只負責接上 visibilitychange 這類事件
 */
export function startPoller({ load, onFeed, onUnauthorized, isHidden, channel = null }: PollerOptions): Poller {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let inFlight = false;
  let queued = false;
  let stopped = false;
  // 自己讀到的登入者 還沒讀到前不收別的分頁轉來的 換人登入時才不會看到別人的
  let viewer: string | undefined;
  // 畫面上那份是什麼時候讀的 是不是別的分頁轉來的
  let shownAt = -Infinity;
  let shared = false;

  const interval = () => (isHidden() ? POLL_HIDDEN_MS : POLL_VISIBLE_MS);

  const schedule = () => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(onTimer, interval());
  };

  // 別的分頁讀到的還在這一輪的間隔內就不讀 照原本的節奏等下一輪
  function onTimer() {
    const age = Date.now() - shownAt;
    if (shared && age >= 0 && age < interval()) schedule();
    else void tick();
  }

  async function tick() {
    if (stopped) return;
    // 正在讀時又要求更新 等這次結束再補讀一次 結果才會是最新的
    if (inFlight) {
      queued = true;
      return;
    }
    clearTimeout(timer);
    inFlight = true;
    controller = new AbortController();
    try {
      const result = await load(controller.signal);
      if (stopped) return;
      if (result.status === "unauthorized") {
        stopped = true;
        onUnauthorized?.();
        return;
      }
      onFeed(result.feed);
      shownAt = Date.now();
      shared = false;
      viewer = result.viewer;
      if (viewer !== undefined) channel?.postMessage({ viewer, at: shownAt, feed: result.feed });
    } catch {
      // 網路斷線或伺服器暫時出錯 下一輪再試
    } finally {
      inFlight = false;
    }
    if (queued && !stopped) {
      queued = false;
      void tick();
    } else {
      schedule();
    }
  }

  // 只收同一個人 比畫面上那份新的
  const onMessage = ({ data }: MessageEvent) => {
    if (stopped || !isSharedFeed(data) || viewer === undefined || data.viewer !== viewer || data.at <= shownAt) return;
    shownAt = data.at;
    shared = true;
    onFeed(data.feed);
  };
  channel?.addEventListener("message", onMessage);

  void tick();

  return {
    refresh: () => void tick(),
    visibilityChanged: () => (isHidden() ? schedule() : void tick()),
    stop() {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      channel?.removeEventListener("message", onMessage);
    },
  };
}
