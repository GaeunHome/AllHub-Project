// 推播與沒網路時的離線頁 只存離線頁這一張 其他回應都不快取
// 換人登入時才不會看到上一個人的資料

// 後面是 offline.html 的 sha256 前 8 碼 改了離線頁要跟著換 瀏覽器才會重新安裝
const OFFLINE_CACHE = "allhub-offline-c622e83a";
const OFFLINE_URL = new URL("/offline.html", self.location.origin).href;

self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      // 略過瀏覽器的 HTTP 快取 存到的是這一版的離線頁
      await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
      await self.skipWaiting();
    })(),
  ),
);

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith("allhub-offline-") && name !== OFFLINE_CACHE).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  ),
);

async function offlinePage() {
  return (await caches.match(OFFLINE_URL, { cacheName: OFFLINE_CACHE })) ?? Response.error();
}

// 只管整頁打開 先走網路 連不上才回離線頁 其他請求照瀏覽器原本的方式
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(fetch(request).catch(offlinePage));
});

function readMessage(event) {
  try {
    return event.data.json();
  } catch {
    return { title: "AllHub 有新通知" };
  }
}

// iPhone 規定每個推播都要顯示 不能略過 tag 跟頁面的系統通知一樣 同一則不會跳兩次
self.addEventListener("push", (event) => {
  const { id, title, body, url } = readMessage(event);
  event.waitUntil(self.registration.showNotification(title, { body, tag: id ? `allhub-notification-${id}` : undefined, icon: "/icons/app/192.png", data: { url } }));
});

async function openTarget(url) {
  const target = new URL(url ?? "/", self.location.origin);
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
  if (!open || target.origin !== self.location.origin) return self.clients.openWindow(target.href);
  await open.focus();
  return open.navigate(target.href);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openTarget(event.notification.data?.url));
});
