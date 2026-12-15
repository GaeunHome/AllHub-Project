# 手機通知（core/push）的注意事項

- 做成 PWA（不用 Capacitor）：`src/app/manifest.ts`、`public/sw.js`、`public/icons/app/`。瀏覽器分頁的圖示是 `src/app/favicon.ico`，不用 `icon.*` 這類檔（網址要登入，登入頁看不到，`favicon.test.ts`）。沒設 `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY` 時通知頁不顯示手機通知。**真實手機還沒驗證**：本機測不到 iPhone 與 Android 的推送服務。
- 發送：`notify()` 寫完站內通知後呼叫 `pushToPhones()`，模組不用各自改。用 `web-push` 的 `generateRequestDetails()` 組請求再經 `externalFetch()`，同時 4 個、每個最多 5 秒；回 404、410 就刪掉那支手機。**不能丟錯**：`sendOnce()` 看到錯誤會放掉認領，站內通知會重寄。log 不記網址（等於這支手機的憑證）。
- 鎖定畫面：`notify()` 的 `push` 是手機上顯示的文字，有金額這類內容的通知要另外給（理財一律是 `LOCK_SCREEN_PUSH`）。
- 訂閱 `/api/push`（POST 訂閱、PATCH 開關、DELETE 取消）：寫入同時比對 `endpoint` 與 `user_id`，同一支手機換人登入時改成目前的人；每人最多 5 支（`PUSH_DEVICE_LIMIT`），超過換掉最舊的。`endpoint` 是瀏覽器送來、伺服器會照著 POST 的網址，只收推送服務的網域（`isPushEndpoint()`）。
- 開關每支手機分開，只記關掉的模組（`core_push_mutes`），存在伺服器（手機關著也要知道哪些不用送）。打開通知頁時會再送一次訂閱，被刪掉的自己補回來。
- 收回：登出前先關掉這支手機（`leaveThisPhone()`，最多等 3 秒，失敗不擋登出）；改密碼與登出其他裝置刪掉其他手機（`removeOtherSubscriptions()`）；重設密碼、停用帳號（`setUserDisabled()`）與 CLI 的 `passwd` 刪掉他所有的手機（站長的決定：訂閱沒有綁登入，用外洩的 cookie 登記的手機只能這樣收回）。`revocation.integration.test.ts` 檢查。
- Service Worker（`public/sw.js`）：系統通知的 tag 跟頁面的一樣是 `allhub-notification-<id>`，同一則不會跳兩次。快取只有離線頁：install 時存進 `allhub-offline-<offline.html 的 sha256 前 8 碼>`（改了離線頁要跟著換 `OFFLINE_CACHE`，`service-worker.test.ts`）。fetch 只管 GET 的整頁導覽：先走網路，連不上才回離線頁，伺服器有回應（就算是錯誤）照原樣給；任何回應都不寫進快取，換人登入時才不會看到上一個人的資料。
- 離線頁 `public/offline.html` 是自己帶樣式的靜態 HTML，不能用 Next 的 CSS 與要登入的 `public/images/`：顏色照 `globals.css` 的 token 抄，圖示是 `public/icons/app/192.png` 內嵌的 data URI（`offline-page.test.ts` 檢查，換了圖示或 token 要一起改）。
- 註冊：`AppShell` 的 `ServiceWorkerRegistration` 讓登入後的每一頁都註冊，只註冊，不要求通知權限也不訂閱（在通知頁按開啟才訂閱）。`proxy.ts` 的 matcher 排除 `offline.html` 與 `sw.js`。
