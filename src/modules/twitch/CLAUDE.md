# Twitch（twitch）的注意事項

- 追蹤每人一份（`twitch_follows`），主播與 EventSub 訂閱共用；頁面、預覽、側欄與開台紀錄只列自己追蹤的。開台紀錄只留開台（使用者的決定）：關台只用條件式 update 把 `is_live` 改成 false（真的改了才讓 `twitch:streamers` 失效），不寫紀錄、不通知。網址與 `normalizeLogin()` 在 `lib/urls.ts`，訂閱失敗的狀態開頭是 `SUBSCRIPTION_FAILED`。
- service 分檔：`streamers.ts`（追蹤、加主播、取消、手動同步）、`subscriptions.ts`（EventSub 訂閱與刪掉沒人追蹤的主播，`twitch:sync` 用）、`stream-events.ts`（EventSub 的開關台、開台紀錄、通知與 `twitch:cleanup`）。`notify()` 的 `module:` 要跟它寫在同一個檔（`architecture.test.ts`），所以模組 id 常數放在 `stream-events.ts`。
- 開台時間表（`lib/schedule.ts`、`stream-schedule.tsx`）：Helix `schedule` 一次一位（`cachedSchedule()` 大家共用，成功 `schedule`、失敗 `external`）；主播沒設定時回 404，當成沒排、不算讀不到；取消的（`canceled_until`）與休假期間不列。**尚未用真實的主播驗證**。
- 畫面用的 Helix（`users`、`streams`、`games`）一次查多位；快取函式先 `hasTwitchEnv()`，沒設定或出錯回 null，畫面退回資料庫的頭像與 `is_live`，不顯示錯誤。直播中＝EventSub 的 `is_live` 或 Helix 查得到（剛開台時 Helix 常常還查不到）。
- 預覽圖：卡片 640x360（`previewUrl`），主播詳情 1920x1080（`largePreviewUrl`），打開詳情才載入。
- 加主播與手動同步前先看 `missingTwitchEnv()`，回說明缺哪個環境變數的訊息，不要只給「詳見伺服器 log」。
- `TWITCH_CLIENT_ID`／`SECRET` 在 `env.ts` 先去掉前後空白（天氣的兩個授權碼也是，其他的不去）。換 token 被拒時：Client ID 錯回 400 `invalid client`、Secret 錯回 403 `invalid client secret`，`lib/api.ts` 的 `TOKEN_REJECTIONS` 換成說明要改哪個變數的訊息，加主播與同步訂閱直接顯示。
