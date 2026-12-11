import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POLL_HIDDEN_MS, POLL_VISIBLE_MS, keepSameFeed, openFeedChannel, startPoller, type FeedChannel, type PollResult } from "../poller";
import type { NotificationFeed } from "../types";

const feed = (total: number): NotificationFeed => ({ unread: { total, byModule: {} }, recent: [] });

function setup(load: (signal: AbortSignal) => Promise<PollResult> = vi.fn(async (): Promise<PollResult> => ({ status: "ok", feed: feed(1) }))) {
  let hidden = false;
  const onFeed = vi.fn();
  const onUnauthorized = vi.fn();
  const poller = startPoller({ load, onFeed, onUnauthorized, isHidden: () => hidden });
  return {
    load,
    onFeed,
    onUnauthorized,
    poller,
    setHidden(value: boolean) {
      hidden = value;
      poller.visibilityChanged();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("keepSameFeed：輪詢回來的內容沒變時不換物件", () => {
  it("跟畫面上的一樣時回傳原本那一個，React 就不會重畫；有變時換成新的", () => {
    const current = feed(2);

    expect(keepSameFeed(current, feed(2))).toBe(current);
    expect(keepSameFeed(current, feed(3))).toEqual(feed(3));
    expect(keepSameFeed(null, feed(2))).toEqual(feed(2));
  });
});

describe("startPoller", () => {
  it("一開始立刻抓一次_之後頁面可見時每 10 秒一次", async () => {
    const t = setup();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.load).toHaveBeenCalledTimes(1);
    expect(t.onFeed).toHaveBeenCalledWith(feed(1));

    await vi.advanceTimersByTimeAsync(POLL_VISIBLE_MS - 1);
    expect(t.load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.load).toHaveBeenCalledTimes(2);
    expect(POLL_VISIBLE_MS).toBe(10_000);
    t.poller.stop();
  });

  it("頁面在背景時放慢（每 60 秒）", async () => {
    const t = setup();
    await vi.advanceTimersByTimeAsync(0);

    t.setHidden(true);
    await vi.advanceTimersByTimeAsync(POLL_HIDDEN_MS - 1);
    expect(t.load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.load).toHaveBeenCalledTimes(2);
    expect(POLL_HIDDEN_MS).toBeGreaterThan(POLL_VISIBLE_MS);
    t.poller.stop();
  });

  it("切回前景_立刻抓一次，再恢復每 10 秒", async () => {
    const t = setup();
    await vi.advanceTimersByTimeAsync(0);
    t.setHidden(true);
    await vi.advanceTimersByTimeAsync(10_000);

    t.setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(POLL_VISIBLE_MS);
    expect(t.load).toHaveBeenCalledTimes(3);
    t.poller.stop();
  });

  it("refresh()_立刻抓；請求還在進行時，等它結束再補抓一次", async () => {
    let release: (() => void) | undefined;
    const load = vi.fn(
      () =>
        new Promise<PollResult>((resolve) => {
          release = () => resolve({ status: "ok", feed: feed(load.mock.calls.length) });
        }),
    );
    const t = setup(load);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);

    t.poller.refresh();
    t.poller.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    release!();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    release!();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.onFeed).toHaveBeenLastCalledWith(feed(2));
    t.poller.stop();
  });

  it("401（session 失效）_停止輪詢並通知", async () => {
    const t = setup(vi.fn(async () => ({ status: "unauthorized" }) as PollResult));
    await vi.advanceTimersByTimeAsync(0);

    expect(t.onUnauthorized).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(POLL_HIDDEN_MS * 3);
    expect(t.load).toHaveBeenCalledTimes(1);
    t.poller.refresh();
    expect(t.load).toHaveBeenCalledTimes(1);
  });

  it("請求失敗（網路斷線、伺服器錯誤）_下一輪照樣再試", async () => {
    const load = vi.fn<(signal: AbortSignal) => Promise<PollResult>>().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValue({ status: "ok", feed: feed(2) });
    const t = setup(load);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.onFeed).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(POLL_VISIBLE_MS);
    expect(t.onFeed).toHaveBeenCalledWith(feed(2));
    t.poller.stop();
  });

  it("stop()_取消進行中的請求、不再抓", async () => {
    let signal: AbortSignal | undefined;
    const load = vi.fn((s: AbortSignal) => {
      signal = s;
      return new Promise<PollResult>(() => {});
    });
    const t = setup(load);
    await vi.advanceTimersByTimeAsync(0);

    t.poller.stop();

    expect(signal!.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(POLL_HIDDEN_MS * 3);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

/** 只認得 message 事件的 BroadcastChannel 替身 deliver 模擬別的分頁轉來的結果 */
function fakeChannel() {
  const listeners = new Set<(event: MessageEvent) => void>();
  const sent: unknown[] = [];
  const channel: FeedChannel = {
    postMessage: (message) => void sent.push(structuredClone(message)),
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  };
  return { channel, sent, deliver: (data: unknown) => listeners.forEach((listener) => listener({ data } as MessageEvent)) };
}

/** 同一個瀏覽器的幾個分頁 一個分頁送出的訊息非同步送到其他分頁 自己收不到 跟真的 BroadcastChannel 一樣 */
function browserTabs() {
  const tabs = new Set<ReturnType<typeof fakeChannel>>();
  return () => {
    const tab = fakeChannel();
    tab.channel.postMessage = (message) => {
      const copy = structuredClone(message);
      for (const other of tabs) if (other !== tab) queueMicrotask(() => other.deliver(copy));
    };
    tabs.add(tab);
    return tab.channel;
  };
}

const okFor = (viewer: string, total: number): PollResult => ({ status: "ok", feed: feed(total), viewer });

function tab(channel: FeedChannel | null, load: (signal: AbortSignal) => Promise<PollResult>) {
  let hidden = false;
  const onFeed = vi.fn();
  const poller = startPoller({ load, onFeed, isHidden: () => hidden, channel });
  return {
    load,
    onFeed,
    poller,
    setHidden(value: boolean) {
      hidden = value;
      poller.visibilityChanged();
    },
  };
}

describe("startPoller：同一個瀏覽器的分頁共用輪詢結果", () => {
  it("別的分頁剛讀到同一個人的通知（比這一輪的間隔新）_這一輪不讀，畫面直接用它", async () => {
    const other = fakeChannel();
    const t = tab(other.channel, vi.fn(async () => okFor("alice", 1)));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.load).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(4_000);
    other.deliver({ viewer: "alice", at: Date.now(), feed: feed(5) });
    expect(t.onFeed).toHaveBeenLastCalledWith(feed(5));

    // 第 10 秒輪到自己 別的分頁 6 秒前才讀過
    await vi.advanceTimersByTimeAsync(6_000);
    expect(t.load).toHaveBeenCalledTimes(1);
    t.poller.stop();
  });

  it("分頁在背景時_用 60 秒的間隔判斷：別的分頁 30 秒前讀的還算新", async () => {
    const other = fakeChannel();
    const t = tab(other.channel, vi.fn(async () => okFor("alice", 1)));
    await vi.advanceTimersByTimeAsync(0);
    t.setHidden(true);

    await vi.advanceTimersByTimeAsync(30_000);
    other.deliver({ viewer: "alice", at: Date.now(), feed: feed(5) });
    // 第 60 秒輪到自己 可見的分頁早就算舊了
    await vi.advanceTimersByTimeAsync(30_000);
    expect(t.load).toHaveBeenCalledTimes(1);
    expect(t.onFeed).toHaveBeenLastCalledWith(feed(5));
    t.poller.stop();
  });

  it("別的分頁轉來的已經超過這一輪的間隔（那個分頁關掉了）_照常自己讀", async () => {
    const other = fakeChannel();
    const t = tab(other.channel, vi.fn(async () => okFor("alice", 1)));
    await vi.advanceTimersByTimeAsync(4_000);
    other.deliver({ viewer: "alice", at: Date.now(), feed: feed(5) });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(t.load).toHaveBeenCalledTimes(1);

    // 第 20 秒 轉來的是 16 秒前的
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.load).toHaveBeenCalledTimes(2);
    expect(t.onFeed).toHaveBeenLastCalledWith(feed(1));
    t.poller.stop();
  });

  it("別人的通知不收（同一個瀏覽器換人登入）：畫面不換、照常自己讀", async () => {
    const other = fakeChannel();
    const t = tab(other.channel, vi.fn(async () => okFor("alice", 1)));
    await vi.advanceTimersByTimeAsync(4_000);

    other.deliver({ viewer: "bob", at: Date.now(), feed: feed(9) });
    expect(t.onFeed).not.toHaveBeenCalledWith(feed(9));

    await vi.advanceTimersByTimeAsync(6_000);
    expect(t.load).toHaveBeenCalledTimes(2);
    t.poller.stop();
  });

  it("自己還沒讀到過（不知道登入的是誰）_別的分頁轉來的一律不收", async () => {
    const other = fakeChannel();
    const load = vi.fn<(signal: AbortSignal) => Promise<PollResult>>().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValue(okFor("alice", 1));
    const t = tab(other.channel, load);
    await vi.advanceTimersByTimeAsync(4_000);

    other.deliver({ viewer: "alice", at: Date.now(), feed: feed(5) });
    expect(t.onFeed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(load).toHaveBeenCalledTimes(2);
    t.poller.stop();
  });

  it("同一個人開兩個分頁_每一輪只有一個分頁讀，另一個用轉來的（一分鐘 7 次，以前是 13 次）", async () => {
    const open = browserTabs();
    const loadA = vi.fn(async () => okFor("alice", 100 + loadA.mock.calls.length));
    const loadB = vi.fn(async () => okFor("alice", 200 + loadB.mock.calls.length));
    const a = tab(open(), loadA);
    await vi.advanceTimersByTimeAsync(3_000);
    const b = tab(open(), loadB);

    // A 在第 0 秒讀過一次 之後每輪都用 B 轉來的 B 在第 3 13 23 33 43 53 秒讀
    await vi.advanceTimersByTimeAsync(57_000);
    expect(a.load).toHaveBeenCalledTimes(1);
    expect(b.load).toHaveBeenCalledTimes(6);
    expect(a.onFeed).toHaveBeenLastCalledWith(feed(206));
    expect(b.onFeed).toHaveBeenLastCalledWith(feed(206));
    a.poller.stop();
    b.poller.stop();
  });

  it("沒有 BroadcastChannel 的瀏覽器_每個分頁照舊各自輪詢", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const a = tab(openFeedChannel(), vi.fn(async () => okFor("alice", 1)));
    const b = tab(openFeedChannel(), vi.fn(async () => okFor("alice", 2)));

    await vi.advanceTimersByTimeAsync(POLL_VISIBLE_MS * 2);
    expect(a.load).toHaveBeenCalledTimes(3);
    expect(b.load).toHaveBeenCalledTimes(3);
    a.poller.stop();
    b.poller.stop();
  });
});
