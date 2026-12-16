---
paths:
  - "src/core/retention/**"
  - "src/**/cleanup*.ts"
  - "src/**/cron.ts"
  - "src/**/data/schema.ts"
  - "src/core/db/schema.ts"
  - "src/core/ui/terms-page.tsx"
  - "src/**/service/maintenance.ts"
---

# 資料保留

沒列在這裡的資料永久保留，刪除帳號時依使用者的資料一起刪除。

- 通知類紀錄留 14 天（`core/retention/index.ts`，刪除用 `deleteExpired()`）：`twitch_stream_events`、`starrail_checkin_logs`（各模組的 `cleanup` 排程）與 `core_notifications`（`notifications:cleanup`）。
- 錯誤與警告紀錄 `core_logs` 留 3 天（站長的決定，`LOG_RETENTION_DAYS`，`logs:cleanup`）：照最後一次發生的時間算，還在發生的留著；同一小時同一則合併成一列。
- 操作紀錄 `core_audit_logs` 留 7 天（`AUDIT_RETENTION_DAYS`，`audit:cleanup`）：有 IP 原文，比通知類短；刪除帳號後已經記下的留到期滿。
- 公告 `core_announcements` 結束超過 30 天、邀請 `core_invites` 到期或撤銷超過 30 天，由 `notifications:cleanup` 一起刪掉（不另外登記排程）；沒寫結束時間的公告留到站長刪除。刪掉邀請不影響已經註冊的人（模組權限註冊時已經寫進 `core_module_denials`，沒有外鍵指向邀請）。
- 系統狀態 `core_cron_status`、`core_service_status` 只更新不新增，沒有清理排程；排程的摘要會顯示在站長的頁面上，不寫成員的遊戲暱稱與數值。
- 認領紀錄在 `core_rate_limits`，一天後清掉，所以靠它的提醒時段都要短於一天（星穹鐵道、天氣、提醒與倒數、排程異常）。
- 最後上線 `core_users.last_seen_at` 只有一個時間，不留歷史。上傳的頭像 `core_avatar_images` 每人一張，換掉時刪舊的。
- YouTube：
  - `youtube_videos` 不用 14 天：每個人的清單是自己追蹤頻道的最新 20 支，`youtube:cleanup` 刪掉 Shorts 與不在任何人最新 20 支裡、發布超過 48 小時的影片（留 48 小時是 hub 在 24 小時內重送時才不會重複通知）。
  - `youtube_translations` 永久保留，影片或頻道被清掉也不刪（沒有外鍵），花錢翻好的字幕重看不用再付費。
  - `youtube_saved_videos` 留到使用者自己移除或刪除帳號，只有清單滿了時先擠掉最舊的自動項目。
- 理財：信用卡帳單 `savings_card_bills` 每張卡只留最新 5 張（`savings:recurring` 清）；資產走勢 `savings_asset_days` 只留圖上看得到的天數（`TREND_DAYS`，`savings:trend` 清，不分使用者）。
- 旅遊的旅程回程 7 天後由 `travel:cleanup` 刪掉（`RETENTION_DAYS`，照台北日期），沒有成員的旅程也一起清掉。
- 提醒與倒數：不重複的日期過了由 `reminders:daily` 刪掉（只刪擁有者沒停用的），重複的留到使用者自己刪。
- 自動兌換試過的兌換碼（`starrail_redeem_codes`、`zzz_redeem_codes`）只記答案不會變的，留到移除那個帳號；手動輸入的兌換碼與結果不存。躍遷紀錄與絕區零的簽到不存資料庫。
- 韓文學習每天的學習量 `korean_days` 留 400 天（`DAY_RETENTION_DAYS`）：不加排程，存檔時在同一個交易裡順便刪掉自己更早的。跟讀的錄音與語音辨識的結果不存；寫作的文章只存在使用者自己的瀏覽器（站長的決定）。
