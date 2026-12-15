# 通知（core/notifications）的注意事項

- 模組發通知只能用 `core/notify.ts` 的 `notify()`，每個收件人寫一列 `core_notifications`，不呼叫外部服務；`url` 只收 http(s) 或站內路徑。追蹤的通知開關關掉時照樣記錄，只是不列進收件人。鈴鐺、通知頁、輪詢與標已讀都只讀寫登入者自己的通知。
- core 自己的通知（排程失敗與太久沒跑，只寄沒停用的站長）模組 id 是 `system`，名稱、圖示與連結在 `system.ts` 的 `SYSTEM_NOTIFICATIONS`，`notificationSourcesFor(模組, 角色)` 只在站長時加上。core 新增自己的通知也照這樣加一個來源，不要借用模組的 id。
- 首頁的未讀摘要直接用通知中心的同一份輪詢資料（`useNotificationCenter()`，`loaded` 分辨還在載入與沒有未讀），不另外向伺服器讀。
- 輪詢與標已讀用 Route Handler（`/api/notifications`）不用 Server Action：每個分頁一次只送一個 Server Action，會排在觀看頁的翻譯後面。可見時每 10 秒、背景 60 秒。
  - 多個分頁時讀到的結果經 BroadcastChannel（`allhub:notifications:feed`，`openFeedChannel()`）轉給其他分頁（站長要的：省請求與查詢），帶著登入者（GET 的 `viewer`）與讀到的時間，其他分頁只收同一個人、比畫面上新的，還在間隔內就不讀；切回分頁、focus、online 照樣立刻讀，401 各自處理。
  - 內容沒變時沿用原本的物件（`keepSameFeed()`），導覽列、鈴鐺與首頁才不會每 10 秒重畫。跳卡片、提示音、系統通知在 `announce.ts` 的 `announceFresh()`；純邏輯（`poller.ts`、`alerts.ts`、`chime.ts`）不依賴 React。
- 提醒偏好依模組分開（`prefs.ts`，`allhub:notifications:<sound|browser>:<模組 id>`，`createLocalPref`），預設全開，還沒設定的沿用舊的全域值（`fallback`）。模組清單由 `src/app` 傳進來（core 不 import 模組清單），`notifies: false` 的不列。`planAlerts()`：兩種都關的模組只算進未讀數，提示音與系統通知只給 `claimAlerts()` 認領到的；有會發通知的模組開著但沒權限時顯示提示（`permissionNotice()`，`notifies: false` 的模組沿用的全域值不算）。
- 提示音（`chime.ts`）：只在使用者操作的當下（`navigator.userActivation.isActive`）建立或恢復 AudioContext，`unlockOnGesture()` 一直聽到真的解鎖為止；通知進來時聲音還被暫停就不播，不在背景 `resume()`，不然 Chrome 會在主控台警告。
