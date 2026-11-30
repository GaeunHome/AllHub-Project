import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// public/sw.js 是瀏覽器直接載入的檔 用假的 self caches fetch 跑一次
const source = readFileSync(new URL("../../../../public/sw.js", import.meta.url), "utf8");
const offlineHtml = readFileSync(new URL("../../../../public/offline.html", import.meta.url));
const ORIGIN = "https://hub.example.com";
const OFFLINE_URL = `${ORIGIN}/offline.html`;

type Event = { data?: unknown; notification?: unknown; request?: unknown; waitUntil: (work: Promise<unknown>) => void; respondWith: (response: Promise<Response>) => void };
type Listener = (event: Event) => void;
type Requested = { url: string; mode: string; method: string };

/** 假的 CacheStorage 記下每一次寫入 store 是每個快取的網址與內容 */
function fakeCaches(names: string[] = []) {
  const stores = new Map(names.map((name) => [name, new Map<string, string>()]));
  const writes: string[] = [];
  const cacheOf = (name: string) => {
    const store = stores.get(name)!;
    return {
      add: vi.fn(async (request: Request) => {
        writes.push(`${name} add ${request.url}`);
        store.set(request.url, `內容：${request.url}（${request.cache}）`);
      }),
      put: vi.fn(async (request: Request | string) => void writes.push(`${name} put ${typeof request === "string" ? request : request.url}`)),
    };
  };
  const api = {
    open: vi.fn(async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return cacheOf(name);
    }),
    match: vi.fn(async (url: string, options?: { cacheName?: string }) => {
      const body = (options?.cacheName ? [stores.get(options.cacheName)] : [...stores.values()]).map((store) => store?.get(url)).find(Boolean);
      return body ? new Response(body) : undefined;
    }),
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (name: string) => stores.delete(name)),
  };
  return { api, stores, writes };
}

type Windows = { url: string; focus: () => Promise<void>; navigate: (url: string) => Promise<void> }[];

function load(windows: Windows = [], { caches = fakeCaches(), network = vi.fn<(request: Requested) => Promise<Response>>(async () => new Response("網路上的頁面")) } = {}) {
  const listeners = new Map<string, Listener>();
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (name: string, listener: Listener) => listeners.set(name, listener),
    registration: { showNotification: vi.fn(async () => {}) },
    clients: { matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => {}), claim: vi.fn() },
    skipWaiting: vi.fn(),
  };
  new Function("self", "caches", "fetch", source)(self, caches.api, network);
  /** 跑一個事件 回傳 respondWith 收到的回應 沒有呼叫就是 undefined 瀏覽器照原本的方式處理 */
  const run = async (name: string, event: object) => {
    const work: Promise<unknown>[] = [];
    let responded: Promise<Response> | undefined;
    listeners.get(name)!({ ...event, waitUntil: (promise) => work.push(promise), respondWith: (response) => void (responded = response) });
    await Promise.all(work);
    return responded && (await responded);
  };
  return { self, run, caches, network };
}

const navigate = (path: string, method = "GET"): { request: Requested } => ({ request: { url: `${ORIGIN}${path}`, mode: "navigate", method } });
const offline = vi.fn(async () => {
  throw new TypeError("Failed to fetch");
});

/** 裝好的 Service Worker 離線頁已經存在快取裡 */
async function installed(network: (request: Requested) => Promise<Response>) {
  const worker = load([], { network: vi.fn(network) });
  await worker.run("install", {});
  worker.caches.writes.length = 0;
  return worker;
}

describe("沒有網路時的離線頁", () => {
  it("安裝時只存離線頁這一張（略過 HTTP 快取拿最新的），快取名稱帶著 offline.html 的內容雜湊：改了離線頁就換一個快取，瀏覽器才會重新安裝", async () => {
    const { self, run, caches } = load();

    await run("install", {});

    const version = createHash("sha256").update(offlineHtml).digest("hex").slice(0, 8);
    expect(caches.writes).toEqual([`allhub-offline-${version} add ${OFFLINE_URL}`]);
    expect([...caches.stores.get(`allhub-offline-${version}`)!.values()]).toEqual([`內容：${OFFLINE_URL}（reload）`]);
    expect(self.skipWaiting).toHaveBeenCalled();
  });

  it("啟用時刪掉舊版的離線頁快取，別的快取不動", async () => {
    const caches = fakeCaches(["allhub-offline-00000000", "other-cache"]);
    const { self, run } = load([], { caches });

    await run("install", {});
    await run("activate", {});

    expect([...caches.stores.keys()].filter((name) => name !== "other-cache")).toHaveLength(1);
    expect(caches.stores.has("allhub-offline-00000000")).toBe(false);
    expect(caches.stores.has("other-cache")).toBe(true);
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it("整頁打開：先走網路，有網路時就是網路上的頁面，不寫進快取", async () => {
    const { run, network, caches } = await installed(async () => new Response("網路上的頁面"));

    const response = await run("fetch", navigate("/transit"));

    expect(await response!.text()).toBe("網路上的頁面");
    expect(network).toHaveBeenCalledWith(navigate("/transit").request);
    expect(caches.writes).toEqual([]);
  });

  it("整頁打開但沒有網路：回離線頁，也不寫進快取", async () => {
    const { run, caches } = await installed(offline);

    const response = await run("fetch", navigate("/savings"));

    expect(await response!.text()).toBe(`內容：${OFFLINE_URL}（reload）`);
    expect(caches.writes).toEqual([]);
  });

  it("伺服器有回應（就算是錯誤）照原樣給瀏覽器，只有連不上才換成離線頁", async () => {
    const { run } = await installed(async () => new Response("伺服器錯誤", { status: 500 }));

    const response = await run("fetch", navigate("/"));

    expect(response!.status).toBe(500);
  });

  it.each([
    ["站內換頁的 RSC", { url: `${ORIGIN}/transit?_rsc=1`, mode: "cors", method: "GET" }],
    ["API", { url: `${ORIGIN}/api/notifications`, mode: "same-origin", method: "GET" }],
    ["圖片", { url: `${ORIGIN}/images/scenes/banner-home.svg`, mode: "no-cors", method: "GET" }],
    ["沒有 JS 時送出的表單", { url: `${ORIGIN}/login`, mode: "navigate", method: "POST" }],
  ])("%s：不攔，瀏覽器照原本的方式處理，也不寫進快取", async (_name, request) => {
    const { run, network, caches } = await installed(offline);

    expect(await run("fetch", { request })).toBeUndefined();
    expect(network).not.toHaveBeenCalled();
    expect(caches.writes).toEqual([]);
  });
});

const clicked = (url?: string) => ({ notification: { close: vi.fn(), data: { url } } });

describe("手機收到推播", () => {
  it("tag 跟頁面的系統通知一樣 同一則不會跳兩次", async () => {
    const { self, run } = load();

    await run("push", { data: { json: () => ({ id: 7, title: "開台了", body: "小明", url: "/twitch" }) } });

    expect(self.registration.showNotification).toHaveBeenCalledWith("開台了", expect.objectContaining({ body: "小明", tag: "allhub-notification-7", data: { url: "/twitch" } }));
  });

  it("內容讀不出來也要顯示 iPhone 規定每個推播都要有通知", async () => {
    const { self, run } = load();

    await run("push", { data: { json: () => { throw new SyntaxError("bad"); } } });
    await run("push", { data: null });

    expect(self.registration.showNotification).toHaveBeenCalledTimes(2);
  });
});

describe("點通知", () => {
  beforeEach(() => vi.clearAllMocks());

  it("網站開著：回到那個畫面並換到通知的頁面", async () => {
    const page = { url: "https://hub.example.com/weather", focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
    const { self, run } = load([page]);

    await run("notificationclick", clicked("/twitch"));

    expect(page.focus).toHaveBeenCalled();
    expect(page.navigate).toHaveBeenCalledWith("https://hub.example.com/twitch");
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it("網站關著：打開通知的頁面 沒有網址回首頁", async () => {
    const { self, run } = load();

    await run("notificationclick", clicked());

    expect(self.clients.openWindow).toHaveBeenCalledWith("https://hub.example.com/");
  });

  it("連到外面的通知：另外開 不蓋掉開著的網站", async () => {
    const page = { url: "https://hub.example.com/", focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
    const { self, run } = load([page]);

    await run("notificationclick", clicked("https://www.twitch.tv/alice"));

    expect(self.clients.openWindow).toHaveBeenCalledWith("https://www.twitch.tv/alice");
    expect(page.navigate).not.toHaveBeenCalled();
  });
});
