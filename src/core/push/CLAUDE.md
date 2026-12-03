# 手機通知（core/push）的注意事項

全站的規則在根目錄的 `CLAUDE.md` 與 `.claude/rules/`（讀寫相關的檔案時自動載入），這裡只寫這個部分自己的。

- 手機通知（使用者要的，`core/push/`，加到主畫面＋推播）：做成 PWA，不用 Capacitor，`src/app/manifest.ts`、`public/sw.js`、`public/icons/app/`（`flower-2` 放在主色上；瀏覽器分頁的圖示是同一朵花的 `src/app/favicon.ico`，32、16、48px，不用 `icon.*` 這類檔：網址要登入，登入頁看不到，`src/__tests__/favicon.test.ts` 檢查）。沒設 `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY` 時通知頁不顯示手機通知，其他功能照常。
  - 發送：`notify()` 寫完站內通知後呼叫 `push/send.ts` 的 `pushToPhones()`，模組不用各自改，停用與沒權限的人在寫入時就濾掉了。用 `web-push` 的 `generateRequestDetails()` 組請求再經 `externalFetch()`（假服務才接得到），同時 4 個、每個最多等 5 秒，內容用 VAPID 與手機的金鑰加密，推送服務看不到。推送服務回 404、410 就刪掉那支手機。**不能丟錯**：`sendOnce()` 看到錯誤會放掉認領，站內通知會重寄一次；log 不記網址，網址等於這支手機的憑證。
  - 鎖定畫面（使用者要的）：`notify()` 的 `push` 是手機上顯示的文字，理財的通知一律是「理財有一件事要處理」（`service/notices.ts` 的 `LOCK_SCREEN_PUSH`），鈴鐺裡照舊有金額與名稱。新的通知有金額這類內容時也要給。
  - 訂閱：`/api/push`（POST 訂閱、PATCH 模組開關、DELETE 取消，同源、JSON、`currentSession()`）。使用者 id 來自 session，寫入同時比對 `endpoint` 與 `user_id`；同一支手機換人登入時改成目前的人，前一個人的開關不留著；每人最多 5 支（`PUSH_DEVICE_LIMIT`），超過換掉最舊的，弄丟的手機才不會卡住新手機。`endpoint` 是瀏覽器送來的網址，伺服器會照著 POST，所以只收推送服務的網域（`push/rules.ts` 的 `isPushEndpoint()`，擋掉內部位址）。
  - 開關：每支手機分開，只記關掉的模組（`core_push_mutes`），存在伺服器，手機關著也要知道哪些不用送。畫面在通知頁（`push-settings.tsx`），打開時會再送一次訂閱，改過密碼被刪掉的自己補回來。iPhone 要先加到主畫面，畫面照 `pushSupport()` 寫下一步。
  - 登出與改密碼：`account-menu.tsx` 登出前先關掉這支手機（`leaveThisPhone()`，最多等 3 秒，失敗不擋登出）；改密碼與登出其他裝置時刪掉其他手機（`removeOtherSubscriptions()`，表單帶這支手機的 `pushEndpoint`）；用重設密碼連結設好新密碼、站長停用帳號（`admin/service.ts` 的 `setUserDisabled()`）與 CLI 的 `passwd` 刪掉他所有的手機（站長的決定：訂閱沒有綁登入，用外洩的 cookie 登記的手機只能這樣收回）。停用恢復或改好密碼後要在手機上重新開啟（瀏覽器的訂閱還在時，打開通知頁就自動補回；推送服務那邊的訂閱也可能已經失效，就按開啟）。`revocation.integration.test.ts` 檢查停用再恢復後 `notify()` 不會送到舊的手機。
  - Service Worker（`public/sw.js`）處理推播與沒網路時的離線頁；tag 跟頁面的系統通知一樣是 `allhub-notification-<id>`，同一則不會跳兩次。**真實手機還沒驗證**：本機環境測不到 iPhone 與 Android 的推送服務。
  - 離線頁（站長在 v1.4.0 選的柔光背景，`public/offline.html`）：加到主畫面後沒網路時，原本看到的是系統的錯誤頁。這張是自己帶樣式的靜態 HTML，不能用 Next 的 CSS 與要登入的 `public/images/`：顏色照 `globals.css` 的 token 抄過來，背景是三團慢慢飄的柔光（顏色用同一組 token，只動 transform，減少動態時停住；登入頁 v1.5.0 改成照片後柔光只留在這裡，樣子不跟著改），中間一張卡片，深淺色跟著系統，圖示是 `public/icons/app/192.png` 內嵌的 data URI（`offline-page.test.ts` 檢查顏色跟 token 一樣、柔光與動畫、圖示原封不動，換了圖示或 token 要一起改）。
  - 快取只有離線頁這一張：install 時存進 `allhub-offline-<offline.html 的 sha256 前 8 碼>`（改了離線頁要跟著換 `OFFLINE_CACHE`，瀏覽器才會重新安裝，`service-worker.test.ts` 檢查），activate 時刪掉舊版的。fetch 只管 GET 的整頁導覽（`request.mode === "navigate"`）：先走網路，連不上才回離線頁，伺服器有回應（就算是錯誤）照原樣給；RSC、`/api/`、圖片、表單送出都不攔，任何回應都不寫進快取，換人登入時才不會看到上一個人的資料。
  - 註冊：`AppShell` 的 `ServiceWorkerRegistration`（`core/notifications/service-worker.tsx` → `push-client.ts` 的 `registerServiceWorker()`）讓登入後的每一頁都註冊，失敗只是沒有離線頁；只註冊，不要求通知權限也不訂閱，推播照舊在通知頁按開啟（`enablePush()`）才訂閱。`proxy.ts` 的 matcher 排除 `offline.html` 與 `sw.js`，不用登入就讀得到。
