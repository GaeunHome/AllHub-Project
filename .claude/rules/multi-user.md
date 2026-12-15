---
paths:
  - "src/**/service/**"
  - "src/**/data/**"
  - "src/**/web/actions*.ts"
  - "src/**/web/routes/**"
  - "src/core/db/**"
  - "src/core/notify.ts"
  - "src/core/auth/**"
  - "src/__tests__/account-*.ts"
  - "src/__tests__/module-access*.ts"
---

# 多人：依使用者的資料與擁有權

## 依使用者的表

- 依使用者的表都有 `user_id`（NOT NULL），外鍵指向 `core_users`、`on delete cascade`（刪除帳號時一起刪）；旅遊的分帳用 `paid_by`、`from_user`、`to_user`，`core_invites.created_by` 也是 cascade。新的表照同樣寫；core 不能 import 模組，連帶刪除只靠外鍵，不用改 `deleteOwnAccount()`。
- 共用的表：`twitch_streamers`、`twitch_stream_events`、`youtube_channels`、`youtube_videos`、`youtube_translations`、`travel_trips`。可以是 null 的只有翻譯的發起人 `requested_by`（`on delete set null`，翻譯留給其他人）。

## 擁有權

- 使用者 id 一律來自 `requireSession()`（Route Handler 是 `currentSession()`），當 service 函式的第一個參數；不從表單、網址或其他地方拿。表單或網址送來的 id 只決定操作哪一筆。
- 擁有權在 service 的 SQL 裡檢查：收 id 的讀寫同時比對 `user_id`（`where id = ? and user_id = ?`），別人的 id 當作不存在（回 null／false／「找不到…，請重新整理頁面」，不說「沒有權限」，免得透露那筆資料存在）。頁面的選擇（例如 `?account=`）只從自己的清單裡挑。
- 每一類收 id 的 Server Action、Route Handler、頁面都要有 IDOR 測試：用 A 的 session 操作 B 的資料，結果被拒絕或沒有效果（service 的整合測試用 `insertTestUser()` 建兩個人；Server Action 的測試確認傳給 service 的是登入者的 id）。

## 共用的例外

- **YouTube 翻譯共用**：同一支影片所有人看同一份，開始翻譯沿用已經有的。續翻用觀看者自己的 API Key（沒有 Key 只能看）與發起時的專有名詞表快照。重新翻譯與上傳字幕只有發起人或站長（`manageableBy()` 寫進同一個 SQL，頁面用 `canManageTranslation()`），做的人成為新的發起人。
  - 別人發起、還沒翻完的，觀看頁不自動用觀看者的 Key 接著翻，按了「用我的 API Key 繼續翻譯」才跑；自己發起的照舊自動接著翻。
  - 同意只涵蓋觀看者看到的那一份（站長的決定）：`translationInstance()`（翻譯 id 加 `created_at`）交給續翻，換了一份就不鎖、不呼叫 AI，回 `changed`，要再按一次。
  - 錯誤分兩類：AiError 的 `bad_output`、`refused` 是字幕內容的問題，才把共用那一列標成 failed；其他（`auth`、`quota`、`rate_limit`、`network`…）是觀看者自己的問題，放掉鎖、不寫 error，只丟給這次呼叫的人。
  - 專有名詞表存檔時有上限（`GLOSSARY_LIMITS`），送給 AI 時只帶這一批用得到的詞條（`relevantGlossary()`）；上傳字幕最多 5,000 句。
  - 字幕下載不檢查擁有權：登入的人在觀看頁本來就看得到同一份。
- **星穹鐵道與絕區零的 UID 全站唯一**：別人已經連結的 UID 拒絕（整批不寫入），自己重新連結只更新自己那一列；兩個模組各自一張表，互不相干。
- **旅遊的旅程共用**：`travel_trips` 沒有 `user_id`，權限看 `travel_members`。每個讀寫都經 `service/access.ts` 的 `isMemberOf()` 或 `inMemberTrip()`，不是成員回 null 或「找不到這趟旅程」，項目 id 也要比對屬於這趟。建立者不存欄位，最早加入的人就是（`managerOf()`，離開或刪除帳號後交給下一位），只有他能移除成員、動群組連結、刪旅程；移除成員時群組連結換一代，被移除的人拿舊連結回不來。
- **共用的主播與頻道**：追蹤時 upsert 共用的那一列再加自己的追蹤（同一個交易），取消只刪自己的；最後一位取消時才刪主播／頻道與訂閱（交易裡鎖住那一列再數）。刪除帳號留下沒人追蹤的，由每天的 `twitch:sync`、`youtube:renew` 刪掉。
  - 手動的「同步訂閱」「續訂」誰都能按，處理全站共用的訂閱，回應只說自己追蹤的數量，每人 60 秒冷卻。通知開關在 `*_follows.notify_enabled`，畫面用 `FollowedStreamer`／`FollowedChannel`。

## 通知收件人

- `notify({ recipients, … })` 的收件人由各模組決定（追蹤而且開著通知的人、帳號或項目的擁有者、旅程的其他成員；排程異常是所有沒停用的站長，模組 id `system`）；空陣列不寫，刪除或停用的人直接略過。
- 排程寄的提醒同一件事只寄一次：用 `sendOnce()`／`sendOnceEach()` 先認領再寄、寄不出去放掉，或用條件式 update 認領（`last_stamina_alert_at`、`last_notified_on`、`card_notified_on`）、寄不出去退回。

## 停用＝凍結

- 被停用的帳號資料全部保留，追蹤照樣算數（共用的主播與頻道不會被當成沒人追蹤而刪掉）；只是 `notify()` 不寫通知給他，替他做事的排程（星穹鐵道、絕區零、理財的自動記帳、天氣、提醒與倒數）都略過他，恢復後照常（理財補記停用期間的期別，最多 12 期）。新增會用使用者憑證的排程也要照這樣略過；重新加密排程例外，照樣處理所有人。
- 檢查在 `src/__tests__/account-disable.integration.test.ts`，星穹鐵道與絕區零的排程在模組自己的整合測試。
