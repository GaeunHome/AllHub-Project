# 架構

這頁給人看整體架構：程式碼結構、資料表、排程、資料保留、快取與安全，以及怎麼新增與移除模組。寫程式時要遵守的規則：每次都要知道的在 [CLAUDE.md](../CLAUDE.md)，詳細規則照主題放在 `.claude/rules/`（讀寫相關的檔案時才載入），各模組的注意事項在模組資料夾的 `CLAUDE.md`。

## 程式碼結構

所有程式碼都在 `src/`，根目錄只放設定檔與文件。

```text
src/
├─ app/              Next.js 路由，只轉接到 core 或模組
├─ core/             共用基礎（不依賴任何模組）
│  ├─ admin/         管理頁（只有站長）：系統健康、使用者表格與面板、邀請連結、系統狀態、紀錄頁
│  ├─ announcements/ 站長的公告與跑馬燈
│  ├─ audit/         操作紀錄
│  ├─ auth/          帳號、登入／註冊／帳號頁、邀請、次數限制、session
│  ├─ db/            資料庫連線、core 的資料表、migrations
│  ├─ logs/          各功能的錯誤與警告另外存一份
│  ├─ notifications/ 通知中心：鈴鐺、提示卡片、通知頁、輪詢 API
│  ├─ push/          手機通知
│  ├─ retention/     資料保留期與清理
│  ├─ ui/            共用元件與圖示、首頁的排版與卡片外框、使用聲明（/terms）
│  └─ env.ts、cron.ts、cache.ts、crypto.ts、notify.ts、external-url.ts…
├─ modules/
│  ├─ index.ts       模組清單（導覽列、首頁的模組入口）
│  ├─ cron.ts        排程清單（時段寫在各模組的 info.ts）
│  └─ <id>/          twitch、youtube、starrail、zzz、savings、travel、transit、weather、reminders、korean
│     ├─ info.ts     名稱、網址、圖示、排程的時段
│     ├─ cron.ts     排程（選填）
│     ├─ web/        頁面（含首頁卡片 pages/home-card.tsx）、元件、Server Actions、API handler、樣式（*.css）
│     ├─ service/    商業流程與資料庫讀寫
│     ├─ data/       資料表
│     ├─ lib/        純函式、外部 API client
│     └─ dev/        本機假外部服務、測試共用的 fixture（選填，只給測試用）
├─ dev/              命令列工具（account）、假外部服務入口、測試用資料庫與測試輔助
├─ instrumentation.ts 伺服器啟動時接上錯誤與警告的紀錄
└─ proxy.ts          擋未登入的請求
```

## 架構規則

`src/__tests__/architecture.test.ts` 與 `cache-rules.test.ts` 在 `npm test` 時檢查；完整的規則與例外在 `.claude/rules/architecture.md`。最重要的幾條：

- **模組彼此獨立**：模組不能 import 其他模組、模組清單或 `src/app`；`core` 也不能 import 模組。
- **依賴只能往下**：模組內是 `web → service → data → lib`。`web` 不直接存取資料庫；`service`、`data`、`lib` 不碰登入，使用者 id 由 `web` 傳進來。
- **Server Action 先確認登入與權限**：`"use server"` 檔的每個 export，第一個敘述是 `await requireSession()`、`await requireOwner()` 或模組的 `await requireModule("<模組 id>")`；不用登入的只有登入、註冊、重設密碼、登出。
- **`src/app` 只做轉接**：頁面只 render 模組 `web/pages/` 或 core 的頁面元件，route handler 只轉接（例如 `export { GET } from …`）；排程的 `api/cron/hourly` 與 `api/cron/[task]` 例外，把模組的排程與模組清單交給 core。
- **模組 id 一致**：`info.ts` 的 `id`、通知與 log 的 `module`、認領與冷卻的 scope（`<id>:種類`）、瀏覽器偏好的 key（`allhub:<id>:…`）都用資料夾名稱。
- **資料表的位置**：只能定義在 `core/db/schema.ts`（`core_` 開頭）或模組的 `data/schema.ts`（`<id>_` 開頭），每張表都加 `.enableRLS()`。
- **其他**：環境變數只在 `core/env.ts` 讀；日期時間的顯示一律經 `core/time.ts`；對外請求一律經 `externalFetch()`；模組的 `dev/` 只有測試能 import；CSS 只放在 `globals.css`、`core/ui/styles/` 與模組的 `web/*.css`（見 `.claude/rules/ui.md`）。

## 資料表

各模組的資料依使用者分開：依使用者的表都有 `user_id`（不能是空的），外鍵指向 `core_users`，刪除帳號時一起刪除（`on delete cascade`）；共用的表不屬於任何人。

| 資料表 | 依使用者／共用 | 內容 | 保留 |
|---|---|---|---|
| `core_users` | — | 帳號、暱稱、頭像、角色、停用、登入失敗次數、最後上線 | 永久 |
| `core_avatar_images` | 依使用者 | 上傳的頭像，每人一張 | 換照片時刪掉舊的 |
| `core_module_denials` | 依使用者 | 這個人不能用的模組（預設全部能用） | 永久 |
| `core_invites` | 依使用者（建立者） | 邀請，只存雜湊與開放的功能 | 到期或撤銷超過 30 天 |
| `core_rate_limits` | — | 次數限制、冷卻時間、「同一件事只做一次」的認領，都只存雜湊（見〈資料保留〉） | 一小時／一天 |
| `core_notifications` | 依使用者（收件人） | 網站通知 | 14 天 |
| `core_announcements` | — | 站長的公告 | 結束超過 30 天；沒寫結束時間的留到站長刪 |
| `core_push_subscriptions` | 依使用者 | 開了手機通知的手機（每人最多 5 支） | 推送服務說失效、關掉、登出、改密碼、被停用或刪除帳號時刪 |
| `core_push_mutes` | 跟著手機 | 這支手機關掉的模組 | 跟著手機 |
| `core_cron_status`、`core_service_status` | — | 每個排程、每個外部服務最後一次的結果，只更新不新增，只有站長看得到 | 一個一列 |
| `core_audit_logs` | — | 操作紀錄：帳號名稱、IP、功能、操作、對象與結果，只有站長看得到；`actor_id` 不設外鍵，刪除帳號後留到期滿 | 7 天 |
| `core_logs` | — | 各功能印出的錯誤與警告（等級、功能、訊息、次數），同一小時同一則合併成一列，只有站長看得到；不記憑證、網址與回應原文 | 最後一次超過 3 天 |
| `twitch_follows` | 依使用者 | 追蹤的主播、通知開關 | 永久 |
| `twitch_streamers` | 共用 | 主播與 EventSub 訂閱（同一位只訂閱一次） | 沒有人追蹤時刪除 |
| `twitch_stream_events` | 共用 | 開台紀錄（只給追蹤那位主播的人看） | 14 天 |
| `youtube_follows` | 依使用者 | 追蹤的頻道、通知開關 | 永久 |
| `youtube_channels` | 共用 | 頻道與 WebSub 訂閱（同一個頻道只訂閱一次） | 沒有人追蹤時刪除 |
| `youtube_videos` | 共用 | 影片（每個人看自己追蹤頻道的最新 20 支） | 見〈資料保留〉 |
| `youtube_settings` | 依使用者 | 翻譯設定 | 永久 |
| `youtube_ai_keys` | 依使用者 | 每家 AI 一列：加密的 API Key 與模型 | 永久 |
| `youtube_translations` | 共用 | 翻譯好的字幕、發起人（刪除帳號時改成 null）與發起時的專有名詞表 | 永久 |
| `youtube_saved_videos` | 依使用者 | 保留的影片（每人最多 15 部），存標題與頻道名稱的快照，跟影片表沒有外鍵 | 自己移除或刪除帳號時 |
| `starrail_accounts`、`zzz_accounts` | 依使用者 | 連結的 HoYoLAB 帳號、加密的 cookie（UID 全站唯一，兩個遊戲分開）、提醒與自動兌換的設定 | 永久 |
| `starrail_checkin_logs` | 跟著帳號 | 簽到紀錄 | 14 天 |
| `starrail_redeem_codes`、`zzz_redeem_codes` | 跟著帳號 | 自動兌換試過的兌換碼與結果，試過的不再送出 | 移除帳號時一起刪 |
| `savings_accounts` | 依使用者 | 帳戶（存款、投資、信用卡）、規劃與信用卡的設定，不存帳號、卡號 | 永久 |
| `savings_categories` | 依使用者 | 收支的分類、圖示與每月預算 | 永久 |
| `savings_transactions` | 依使用者 | 收入、支出、轉帳、調整與買賣；買賣另外存交割日 `settle_date`，定期定額多扣的退款用 `refund_of_id` 連到那筆買進 | 刪除帳戶時一起刪 |
| `savings_recurring` | 依使用者 | 固定收支 | 永久 |
| `savings_holdings` | 依使用者 | 持股：代號、名稱、股數與總成本 | 刪除投資帳戶時一起刪 |
| `savings_card_bills` | 依使用者 | 信用卡帳單 | 每張卡留最新 5 張 |
| `savings_asset_days` | 依使用者 | 每天的投資市值（資產走勢與每月回顧用） | 90 天 |
| `travel_trips` | 共用（成員） | 旅程 | 回程 7 天後 |
| `travel_members` | 依使用者 | 誰在哪一趟旅程，最早加入的是建立者 | 跟著旅程 |
| `travel_items`、`travel_checks` | 共用（成員） | 行程項目、出發前清單 | 跟著旅程 |
| `travel_comments` | 依使用者（作者） | 行程項目的留言 | 跟著旅程 |
| `travel_expenses` | 共用（成員），記下誰付 | 分帳的一筆（換算後的台幣不存，用時才算） | 跟著旅程，付的人刪除帳號時一起刪 |
| `travel_expense_shares`、`travel_expense_payers` | 依使用者 | 一筆帳由誰分、好幾個人付時每人付多少 | 跟著那筆帳 |
| `travel_settlements` | 依使用者 | 按過「已結清」的金額 | 跟著旅程 |
| `weather_settings` | 依使用者 | 卡片的縣市、下雨與警特報通知的開關 | 永久 |
| `weather_places` | 依使用者 | 天氣頁的城市（每人最多 10 個） | 永久 |
| `transit_routes` | 依使用者 | 常用路線（每人最多 12 條） | 永久 |
| `reminders_items` | 依使用者 | 提醒與倒數 | 不重複的日期過了隔天刪除 |
| `korean_cards` | 依使用者 | 學過的單字卡與複習排程 | 永久 |
| `korean_progress` | 依使用者 | 課、跟讀、TOPIK 練習與寫作的進度（item id 照 `lesson:`、`shadow:`、`topik:`、`write:` 分） | 永久 |
| `korean_settings` | 依使用者 | 每日新單字、連續天數 | 永久 |
| `korean_days` | 依使用者 | 每天的學習量 | 400 天 |

- **擁有權**：Server Action、頁面與 Route Handler 都用登入者的 id 呼叫 service，service 的 SQL 同時比對 `user_id`，別人的 id 一律當作不存在（規則見 `.claude/rules/multi-user.md`）。可以是 null 的擁有者只有共用翻譯的發起人。
- **共用的翻譯**：所有人共用，字幕下載也不檢查擁有權。續翻用觀看者自己的 API Key，別人發起、還沒翻完的要他在觀看頁按「用我的 API Key 繼續翻譯」；只有字幕內容的問題（AI 輸出格式不對、模型拒絕翻譯）才把共用的翻譯標成失敗，觀看者自己的金鑰、額度或連線錯誤只回給他。只有發起人或站長能重新翻譯或換字幕。

## 排程

Vercel Cron 每個 UTC 小時呼叫一次 `GET /api/cron/hourly`，由它跑這個小時該跑的排程；手動跑一個用 `GET /api/cron/<排程>`。兩個都要帶 `Authorization: Bearer <CRON_SECRET>`。替使用者做事或寄通知的排程都略過停用的人與被關掉那個模組的人。

| 排程 | 做什麼 | 時間（台北，大約） |
|---|---|---|
| `starrail:stamina` | 查便箋，開拓力快到門檻、每日與每週內容或終局挑戰還沒做完時提醒 | 每小時 |
| `weather:warnings` | 選的縣市有天氣特報或警報時通知（同一種每人每天最多一則） | 每小時 |
| `zzz:battery` | 絕區零的電量快到門檻時提醒（同一輪只一次） | 每兩小時（雙數點） |
| `starrail:checkin` | 每日簽到（同一個 HoYoLAB 帳號只簽一次） | 0 點（開拓力之前） |
| `savings:recurring` | 補記該自動記的固定收支（最多補 12 期）、寄到期與帳單通知、每張卡只留 5 張帳單 | 0 點 |
| `savings:trend` | 記下前一天的投資市值，清掉 90 天以前的 | 0 點（固定收支之後） |
| `zzz:checkin` → `zzz:reencrypt` | 絕區零每日簽到；cookie 改用目前的金鑰加密 | 1 點 |
| `twitch:cleanup`、`starrail:cleanup` | 刪除超過 14 天的開台紀錄、簽到紀錄 | 2 點 |
| `youtube:cleanup` | 刪掉 Shorts 與不在任何人最新 20 支裡的影片（見〈資料保留〉） | 2 點 |
| `starrail:reencrypt`、`youtube:reencrypt` | HoYoLAB cookie、AI API Key 改用目前的金鑰加密 | 3 點 |
| `travel:cleanup` | 刪除回程超過 7 天的旅程與沒有成員的旅程 | 3 點 |
| `twitch:sync` | 檢查並補建 EventSub 訂閱，刪掉沒有人追蹤的主播 | 4 點 |
| `youtube:renew` | 續訂快到期的 WebSub 訂閱，刪掉沒有人追蹤的頻道 | 4 點 |
| `audit:cleanup` | 刪除超過 7 天的操作紀錄 | 4 點 |
| `logs:cleanup` | 刪除最後一次超過 3 天的錯誤與警告紀錄 | 4 點 |
| `notifications:cleanup` | 刪除過期的通知、公告與邀請 | 5 點 |
| `weather:rain` | 選的縣市今天降雨機率 50% 以上時提醒帶傘（每人每天最多一則） | 6 點 |
| `reminders:daily` | 寄到期的提醒，再刪掉日期過了的；中午補寄早上沒寄出去的 | 7 點、12 點 |
| `starrail:redeem` | 兌換社群清單上還沒試過的碼（帳號要打開自動兌換） | 12 點（開拓力之後） |
| `zzz:redeem` | 絕區零的自動兌換，做法同上 | 13 點 |

每個小時跑哪些（UTC，括號是台北）：

| UTC | 排程 |
|---|---|
| 每個小時 | `starrail:stamina`、`weather:warnings` |
| 雙數的小時 | 再加 `zzz:battery` |
| 4（12 點） | 再加 `starrail:redeem`（開拓力之後）、`reminders:daily` |
| 5（13 點） | 再加 `zzz:redeem` |
| 16（0 點） | 再加 `starrail:checkin`（開拓力之前）、`savings:recurring` → `savings:trend` |
| 17（1 點） | 再加 `zzz:checkin` → `zzz:reencrypt` |
| 18（2 點） | 再加 `starrail:cleanup`（開拓力之後）、`twitch:cleanup`、`youtube:cleanup` |
| 19（3 點） | 再加 `starrail:reencrypt`（開拓力之後）、`youtube:reencrypt`、`travel:cleanup` |
| 20（4 點） | 再加 `twitch:sync`、`youtube:renew`、`audit:cleanup`、`logs:cleanup` |
| 21（5 點） | 再加 `notifications:cleanup` |
| 22（6 點） | 再加 `weather:rain`（警特報之前） |
| 23（7 點） | 再加 `reminders:daily` |

**Vercel Cron**

- Hobby 方案每一條排程一天最多跑一次、只保證在設定的那個小時內執行，每個專案最多 100 條。所以 `vercel.json` 固定 24 條，每個 UTC 小時整點一條，都呼叫 `/api/cron/hourly`，排程再多也不改（`src/modules/__tests__/cron.test.ts` 檢查）。
- 時段只寫在模組 `info.ts` 的 `crons`（`hours`；core 自己的在 `core/cron.ts`）。`runDueCrons()` 照現在的 UTC 小時挑出來，同一個模組的照 `crons` 的順序一個接一個跑，不同模組同時跑，一個丟錯不影響其他；結果寫進 `core_cron_status`，站長在 `/admin/status` 看。
- **時間上限**：route 沒有設 `maxDuration`，同一個小時的排程共用 Fluid compute 的預設 300 秒，所以它要開著（見 [部署](deploy.md#2-vercel匯入-repo填環境變數)）。
  - 每次呼叫開始時算一個共用的 deadline（開始後 220 秒，`INVOCATION_BUDGET_MS`）：過了只是不開始新的，已經送出的最慢一個 HoYoLAB 帳號約 60 秒，再留 20 秒寫結果，合計在 300 秒內。
  - 會等外部服務的排程用 `core/concurrency.ts` 的 `cronDeadline(自己的上限, context)` 取早的：兩個遊戲的簽到與開拓力或電量（180 秒）、自動兌換（30 秒），YouTube 的續訂（120 秒）與清理 Shorts（60 秒）。同一個模組前面的用掉多少，後面的就少多少；沒輪到的帳號、頻道或兌換碼留給下一輪，摘要寫出剩幾個。
  - 最久的是 UTC 16 點（星穹鐵道先簽到再查開拓力）與 UTC 4 點（開拓力加自動兌換），約 280 秒加幾秒寫結果；代價是簽到用掉大部分時間時，那個小時的開拓力只查得到一部分帳號。新增排程或換小時前照這樣估算。
  - 被 300 秒砍掉時，還沒跑完的排程連結果都記不下來，由之後的「太久沒跑」檢查發現。
- Vercel 偶爾會漏送或重送（[官方說明](https://vercel.com/docs/cron-jobs/manage-cron-jobs#cron-job-delivery-and-idempotency)）：排程都可以重跑，自動記帳與提醒會先認領，不會做兩次；漏送時每天的排程要等隔天或手動補跑。
- **太久沒跑**：`core/cron-schedule.ts` 的 `overdueNote()` 照 `hours` 算兩次之間最長的間隔，再加 2 小時寬限（每小時的 3 小時、每天的 26 小時），超過就在系統狀態頁標黃色；上次失敗的維持紅色。
- **通知站長**（`core/cron-alerts.ts`）：每次呼叫一開始就檢查有沒有太久沒跑的（放在開始，被 300 秒砍掉也檢查得到），排程丟錯時寄「排程失敗」，同一個排程一天最多一則。部分失敗不寄，只在系統狀態頁標紅色。

**GitHub Actions**

- `cron.yml` 只用來手動執行一個排程（例如補跑、換金鑰後立刻重新加密），需要 GitHub Secrets 的 `HUB_URL` 與 `CRON_SECRET`；公開 repo 的 log 誰都看得到，所以只印 HTTP 狀態碼。
- 不用 GitHub 的定時排程：它常常略過，開拓力提醒用它時實際一天只跑 4–5 次、間隔 3–8 小時。
- `ci.yml`：PR 與 main 上同時跑測試（分三份，`--pool=forks`）與 lint → build → typecheck。`db-migrate.yml`：main 的 migration 有變動或手動執行時套用。

**手動執行**

- `curl -H "Authorization: Bearer $CRON_SECRET" https://<網址>/api/cron/<排程>`：一次跑一個，時段不用對（`hours` 只決定 `/api/cron/hourly` 什麼時候跑它）；`/api/cron/hourly` 也可以手動呼叫，跑的是現在這個 UTC 小時該跑的全部。
- 回應是 `{"results":{…}}`，失敗時只寫「失敗（詳見伺服器 log）」。密鑰錯誤回 401；排程名稱錯誤回 404 並列出所有排程（`constructor` 這類名稱也是 404）。
- `weather:rain` 要補跑請在台北 6 點以後：每人每天只寄一則，6 點前跑看的是前一天晚上開始的時段，寄了之後 6 點的排程就不會再寄。

## 資料保留

每種資料留多久寫在上面資料表的「保留」，誰清、怎麼清的細節在 `.claude/rules/data-retention.md`。要另外說明的：

- **YouTube 影片：每人只看最新 20 支**。`youtube:cleanup` 刪掉不在任何人最新 20 支裡、而且發布超過 48 小時的影片（hub 在 24 小時內重送時要找得到原本那一列，才不會重複通知），翻譯不刪。用「最新 20 支」而不是天數，更新少的頻道清單才不會變空，資料量也有上限。
- **Shorts 不留**：`youtube:cleanup` 先對照每個有人追蹤的頻道的 RSS 刪掉 `/shorts/` 的影片；RSS 裡沒有、還在清單上的再逐支確認（每次最多 50 支，讀 RSS 與確認合計最多 60 秒，超過的隔天再試）。這一步出錯或超過時間都不擋後面的刪除。已經通知過、發布不到 48 小時的 Shorts 先留著，但不算進最新 20 支。
- **翻譯好的字幕永久保留**：影片被清掉、頻道沒有人追蹤而被刪除時都不刪（沒有外鍵），花錢翻好的字幕重看不用再付費。保留的影片也一樣，自己移除或刪除帳號時才刪。
- **提醒與倒數**：不重複的日期過了，隔天早上由 `reminders:daily` 刪掉，排程跑之前畫面就不顯示；停用的人不刪，恢復後的下一次排程才刪。
- **韓文學習**：每天的學習量留 400 天，每次存檔時順便刪掉自己更早的（不加排程）。跟讀的錄音與語音辨識的結果不存，寫作的文章只存在使用者自己的瀏覽器。
- **刪除帳號**：依使用者的資料一起刪除；共用的翻譯留下（發起人改成 null），主播與頻道在沒有人追蹤時由取消追蹤的最後一個人或每天的 `twitch:sync`、`youtube:renew` 刪掉。
- **`core_rate_limits`**：註冊與邀請碼的嘗試次數、再輸入密碼的次數、用過的驗證碼 nonce、手動同步與 HoYoLAB 換新的冷卻時間，以及提醒與排程異常通知「今天寄過了沒」的認領，都只存 IP、id 或日期的雜湊。超過一天的在下一次有人登入、註冊、按同步或排程發提醒時順便刪除，不另外排程。
- **不存**：畫面上即時讀的外部資料（直播狀態、即時便箋與遊戲資料、收盤價、天氣、TDX 等，見〈快取〉的表）只放在快取；手動輸入的兌換碼與兌換結果不存也不快取。圖片由瀏覽器直接向平台的 CDN 載入，網站不轉送也不存（星穹鐵道的小圖示內建在 `public/icons/starrail/`）。
- **會存進資料庫的平台資料**：追蹤時存下的主播與頻道名稱和頭像網址、主播有沒有在直播（EventSub 寫入的 `is_live`）、影片的標題與發布時間、連結時查到的遊戲帳號資料（UID、暱稱、伺服器、等級與 cookie 裡的 `ltuid`）、自動兌換試過的兌換碼與結果（只記不會變的）、保留影片時的標題與頻道名稱快照、新增持股時抄下的股票名稱，以及上面列的通知、開台與簽到紀錄、翻譯（使用聲明第四節照這份寫）。

## 快取

頁面與鈴鐺讀的資料都有快取（Vercel 上是 Runtime Cache）。網站上的修改、webhook 與排程寫入時讓對應的快取失效，所以重新整理頁面通常只查一次資料庫（確認登入）。寫法規則（`use cache: remote`、tag、誰讓快取失效）見 `.claude/rules/cache.md`。

- **依使用者的資料**：快取函式的第一個參數是使用者 id，每個人各自一份；tag 只到資料表層級，任何人的寫入都讓整張表的快取失效（使用者少，多查幾次資料庫比漏掉失效安全）。翻譯是共用的，所有人讀同一份。
- **外部資料**：不存資料庫，只放快取，效期依資料變動的頻率：

  | 資料 | 效期 | profile |
  |---|---|---|
  | Twitch 直播狀態、觀看人數、預覽圖 | 最多 2 分鐘 | `live` |
  | Twitch 主播的開台時間表 | 15 分鐘重讀，最多 6 小時 | `schedule` |
  | TDX 的即時到站與誤點 | 最多 1 分鐘 | `board` |
  | HoYoLAB 即時便箋；絕區零今天簽了沒 | 最多 5 分鐘 | `external` |
  | 氣象署的天氣警特報 | 一分鐘重讀，最多一小時 | `warnings` |
  | 環境部的空氣品質 | 15 分鐘重讀，最多一小時 | `air` |
  | HoYoLAB 角色、開拓月曆、活動日曆、終局戰績、躍遷紀錄；絕區零的戰績首頁、代理人、調頻紀錄與簽到獎勵 | 15 分鐘重讀，最多 6 小時 | `hoyolab` |
  | TDX 的公車班距 | 最多 30 分鐘 | `records` |
  | 氣象署的天氣預報、一週與每小時預報；Open-Meteo 的一週預報 | 15 分鐘重讀，最多 6 小時 | `forecast` |
  | TDX 的時刻表 | 半天重讀，最多一天 | `timetable` |
  | 證交所與櫃買中心的收盤價；最新的匯率 | 每小時重讀，最多 6 小時 | `quotes` |
  | Twitch 頭像、離線橫幅、遊戲封面；YouTube 頻道頭像、影片資訊；HoYoLAB 遊戲頭像；TDX 的公車站牌、票價與捷運的行車時間 | 最多一天 | `avatar` |
  | TDX 的車站與捷運路線；過去日期的匯率 | 一天重讀、最多 30 天 | `stations` |
  | 絕區零 HoYoWiki 的全身立繪 | 一天重讀、最多 30 天 | `wiki` |

  - 讀不到（被擋、出錯、資料不公開）時只快取幾分鐘，之後再試；收盤價只讀到其中一個來源時也一樣。
  - EventSub 收到開台或關台時，直播狀態跟著重抓；重新連結 HoYoLAB 帳號、cookie 失效的標記改變時，HoYoLAB 的資料跟著重抓，每小時的開拓力排程沒改到帳號就不會讓它重抓。
- **管理頁**：使用者與邀請清單有快取，登入檢查不快取。用 `npm run account` 建帳號時不會通知快取，清單可能晚一點才出現。
- **直接改資料庫**：在 Supabase 後台直接改資料時快取不會知道，最多一天後才更新；**重新部署會立即生效。**

## 安全

規則與實作在 `.claude/rules/security.md`；部署時要做的設定見 [部署 › 回滾與部署保護](deploy.md#回滾與部署保護) 與 [防機器人與被攻擊時](deploy.md#防機器人與被攻擊時)。

- **角色與權限一律以資料庫為準**：`core_users.role` 是 `owner`（站長）或 `member`，第一個帳號由 `npm run account create` 建立就是站長，其他人只能用邀請連結註冊、一律是成員。cookie 只帶使用者 id 與 session 版本，`requireSession()` 每次都查資料庫；管理頁與它的 Server Action 都呼叫 `requireOwner()`，導覽列的「管理」只是不顯示。
- **模組權限**：`core_module_denials` 只記不能用的，站長一律全部能用。`requireModule()` 每次請求都查，不能用的導回首頁、不說原因，直接 POST 那個模組的 Server Action 也被擋；沒權限等於凍結，資料保留，通知與排程略過他。
- **每個操作都再驗證一次**：`proxy.ts` 擋下未登入的請求，每個 Server Action 與讀資料的元件還會再確認。表單或網址送來的 id 只決定操作哪一筆，service 一律比對登入者的 id，改 id 去操作別人的資料會被當作不存在（每一類都有測試）。
- **公開頁面**：`/login`、`/register`、`/reset-password`、`/terms`、驗證碼圖片 `/api/auth/captcha`，以及加到主畫面用的檔案、離線頁、`public/icons/`、登入頁的照片與 `/favicon.ico`，裡面沒有任何人的資料（`proxy.ts` 的 matcher 整段比對，`/registerx` 照樣要登入）。
- **邀請制註冊**：邀請碼是 32 bytes 的亂數，資料庫只存 sha256，完整連結只在建立當下出現一次。用掉一次是條件式 update，跟建立帳號在同一個交易裡，不會超過次數。註冊頁沒有有效的邀請碼就不顯示表單，有蜜罐欄位；邀請碼有效時才會說帳號已被使用，沒有邀請的人不能拿它查帳號。
- **圖形驗證碼**（登入與註冊）：伺服器把 5 個字畫成扭曲的 SVG `<path>`，找不到字元本身。cookie 只放 nonce、到期時間與 HMAC，沒有答案；偽造或改過的 cookie 在寫資料庫之前就被擋下，每個 nonce 只能用一次（答錯也算）。本機 E2E 可以用 `DEV_CAPTCHA_CODE` 固定驗證碼，production 一定不會生效。
- **登入**：密碼用 scrypt 雜湊，新密碼要 8 個字元以上、同時有英文大寫與小寫。錯誤一律「帳號或密碼錯誤」（帳號不存在、鎖定中也一樣，也都跑一次 scrypt），只有密碼正確時才說明帳號已停用。
- **次數限制**：
  - 同一個 IP 15 分鐘內錯 5 次鎖 15 分鐘（記憶體，盡力而為）；同一個帳號連錯 5 次鎖 15 分鐘，之後每 5 次鎖 30、60 分鐘（資料庫，換 IP 也一樣，先占用一次再驗密碼，同時送很多請求也多猜不到）。
  - 註冊、用錯邀請碼與重設密碼，每個 IP 每小時最多 10 次。計數存在 `core_rate_limits`（serverless 的記憶體不共用），IP 用 `SESSION_SECRET` 做 HMAC 後才存。
  - 改密碼、登出其他裝置與刪除帳號要再輸入密碼，三個共用每個帳號 15 分鐘 5 次。偷到 cookie 的人可以故意用掉這 5 次（登入不受影響），這時請站長產生重設密碼連結，偷來的 cookie 會跟著失效。
- **登入狀態**：cookie 保留 30 天。改密碼、登出其他裝置、重設密碼與被停用都讓 session 版本加一，其他裝置的 cookie（包括被偷走的）立刻失效，那些手機的推播訂閱也一起刪掉。登出後登入頁整頁重新載入一次，下一個在同一個分頁登入的人才看不到上一個人打到一半的表單。
- **停用與刪除**：站長可以停用或刪除其他帳號，不能是自己。停用等於凍結：立刻登出，排程不替他做事、不寄通知給他，資料保留，恢復後要重新登入。每個人都可以輸入密碼刪除自己的帳號（最後一個未停用的站長不行）。
- **重設密碼連結**：不存資料庫，是對「使用者 id、session 版本、1 小時的到期時間」做的 HMAC（金鑰從 `SESSION_SECRET` 衍生）。設好新密碼時版本加一，所以只能用一次。取捨是連結收不回來，要讓它失效就停用再恢復那個帳號。成功與失敗都寫進操作紀錄。
- **共用訂閱的手動同步與續訂**：所有人都能按，回應只說自己追蹤的，不透露全站的數量；每人 60 秒一次。
- **外部服務的端點**：Twitch EventSub 驗 HMAC-SHA256；YouTube WebSub 推送驗 HMAC-SHA1，訂閱確認要帶跟頻道綁定的驗證碼；排程要帶 `CRON_SECRET`。
- **加密欄位**：HoYoLAB cookie 與 AI API Key 用 AES-256-GCM 加密後才存，畫面與 log 都不顯示原文（換金鑰見 [密鑰管理](secrets.md)）。
- **手機通知**：內容用手機自己的金鑰加密，推送服務看不到；鎖定畫面會被別人看到，所以理財的通知只寫「理財有一件事要處理」。訂閱的網址只收推送服務的網域。Service Worker 只快取離線頁，其他回應都不存。
- **安全標頭**（`next.config.ts`）：不能被 iframe 嵌入、`nosniff`、跨站只送網域當 referrer（YouTube 的播放器沒有 referrer 會拒絕播放）、用不到的權限都關掉，麥克風只開給自己的網域（跟讀要錄音）。CSP 不限制腳本：每個請求換 nonce 會讓 Cache Components 的靜態外框不能先給，YouTube 播放器與 Geetest 也要載入外部腳本。HSTS 由 Vercel 加上。
- **不讓搜尋引擎收錄**：`/robots.txt` 全部 Disallow，每一頁帶 `noindex, nofollow`。
- **資料庫**：連 Supabase 一律加密並只信任它的根憑證（`core/db/tls.ts`，見 [部署 › 資料庫連線的加密](deploy.md#資料庫連線的加密)）。每張表都開了 RLS、沒有 policy：網站與 db-migrate 用資料表的擁有者連線不受影響，Supabase 的 Data API 就算拿到 anon key 也一列都讀寫不到（建議關掉，見 [部署 › Supabase 的 Data API 建議關閉](deploy.md#supabase-的-data-api-建議關閉)）。
- **不把密鑰放進 repo**：`.env*` 都在 `.gitignore`（只有不含值的 `.env.example` 例外），密鑰只放在 Vercel 與 GitHub Secrets。錯誤回應與 log 只記錯誤種類，不帶可能含憑證的原文。

## 新增模組

1. **建目錄**：建 `src/modules/<id>/`，照上面的結構放檔案。資料夾名稱就是模組 id，資料表名稱以 `<id>_` 開頭、加 `.enableRLS()`。
2. **路由**：
   - 頁面放在 `src/app/(main)/<id>/page.tsx`，只 render 模組 `web/pages/` 的元件；API 放在 `src/app/api/<id>/…/route.ts`，只轉接 `web/routes/` 的 handler。`maxDuration` 這類設定要直接寫在 `src/app` 的檔案裡。
   - 外部服務呼叫的端點（webhook）不走登入：加進 `src/proxy.ts` 的 matcher 排除清單（整段比對，後面接 `(?:/|$)`），`src/__tests__/proxy.test.ts` 加一條，端點自己驗簽章。
3. **登記模組**：在 `src/modules/index.ts` 登記 `info`。不會發通知的模組在 `info.ts` 設 `notifies: false`，它就不會出現在「提醒方式」。
4. **圖示與顏色**：`info.ts` 的 `icon` 是 `public/` 底下的單色 SVG；通用圖示放 `public/icons/ui/`、名稱加進 `core/ui/icon.tsx` 的 `UI_ICON_NAMES`。品牌色從 `ModuleAccent`（`core/module.ts`）挑，要新的顏色時在 `globals.css` 加淺色與深色的 `--accent-*`。模組的樣式放在 `web/*.css`，在 `src/app/globals.css` 用 `@import` 引入，class 的前綴登記在 `architecture.test.ts` 的 `MODULE_CSS_PREFIXES`（見 `.claude/rules/ui.md`）。
5. **排程**（有的話）：
   - 在 `src/modules/cron.ts` 用 `expiringTask()` 登記；`info.ts` 的 `crons` 加中文名稱與在哪幾個 UTC 小時跑（只能手動跑的寫空陣列並列進 `src/modules/__tests__/cron.test.ts` 的 `MANUAL_ONLY`）。`vercel.json` 不用改。同一個模組的排程照 `crons` 的順序跑，有先後關係的照順序寫。只能是每天固定的小時，每週或每月的要先改 `core/cron-schedule.ts`。
   - 會等外部服務的排程要有自己的時間上限（`cronDeadline()`，見上面〈Vercel Cron〉），先估算那個小時加起來的時間。排程的函式第一個參數不是 `context` 時，在 `cron.ts` 包一層 `(context) => …`。
   - `src/modules/__tests__/cron.cache.integration.test.ts` 的 `EXPECTED` 加一列（這個排程讓哪些 tag 失效），再更新上面的排程表與每個小時跑哪些。
6. **環境變數**（有的話）：加在 `src/core/env.ts`，依同樣順序加進 `.env.example`；`src/dev/test-env.ts` 加這組的測試值與 `stub…Env()`，並放進 `stubAllEnv()`（`env.test.ts` 檢查）；取得方式寫進 [密鑰管理](secrets.md)。
7. **首頁卡片**（選填）：在 `web/pages/home-card.tsx` 用 `core/ui/home-card.tsx` 的 `HomeCard` 包住卡片內容，內容先 `requireModule("<模組 id>")` 再讀自己的 `service/cached.ts`；再到 `src/app/(main)/page.tsx` 放進 `top`、`wide`、`half` 或 `compact`（排法見 `.claude/rules/architecture.md`）。要放進最上面「今天要注意」的事寫在 `web/pages/home-notices.tsx`。只有首頁卡片、沒有自己頁面的模組在 `info.ts` 設 `homeOnly: true`。
8. **讀寫資料與通知**：
   - 每個人自己的資料表加 `user_id`（NOT NULL，外鍵指向 `core_users`、`on delete cascade`），service 的讀寫一律比對登入者的 id，並寫擁有權（IDOR）測試（見 `.claude/rules/multi-user.md`）。
   - 在 `src/__tests__/account-deletion.integration.test.ts` 的 `seedEverything` 補一筆這張表的資料：測試從資料庫的外鍵列出每張指向 `core_users` 的表，沒放資料、不是 cascade 或可以是空的都會失敗。
   - 排程會用使用者的憑證或寄通知時，略過停用的人，在 `src/__tests__/account-disable.integration.test.ts` 或模組自己的整合測試加一條。
   - 頁面讀資料用 `service/cached.ts` 的快取函式，寫入時讓對應的 tag 失效（見 `.claude/rules/cache.md`）；發通知用 `core/notify.ts` 的 `notify()`。
9. **假外部服務**（有的話）：放在 `dev/mock.mjs`，`npm run mock:external` 會自動載入；它的測試用 `src/dev/mock-request.ts` 的 `mockRequest()`。跟別的模組打同一個外部介面時（例如兩個遊戲的 HoYoLAB 角色查詢），只回自己的請求（看 `game_biz` 這類參數）。
10. **Migration**：`npm run db:generate` 產生，跟程式一起 commit；一個版本最多一個，要跟還在跑的舊程式相容（先擴充再收斂，見 [部署 › 之後的部署](deploy.md#之後的部署)）。
11. **文件**：在 [模組設定與使用](modules.md) 加上這個模組；使用聲明（`core/ui/terms-page.tsx`：存了哪些資料、留多久、會連到哪些外部服務）跟著改；模組資料夾裡建 `CLAUDE.md` 寫注意事項（每個模組都要有，`architecture.test.ts` 檢查）。

## 移除模組

刪資料表要分兩版（部署時舊程式還在跑，見 [部署 › 之後的部署](deploy.md#之後的部署)）。

1. **這一版：拿掉程式**
   - 入口：`src/modules/index.ts`、`src/modules/cron.ts`、`src/app` 的頁面與 API、首頁的卡片（`src/app/(main)/page.tsx`）、`src/proxy.ts` 的 matcher 與 `src/__tests__/proxy.test.ts`。
   - 刪掉 `src/modules/<id>/`，拿掉 `cron.cache.integration.test.ts` 的 `EXPECTED` 與 `account-disable.integration.test.ts` 裡它的那一段。
   - 環境變數：`src/core/env.ts`、`.env.example`、`src/dev/test-env.ts`（含 `stubAllEnv()`），Vercel 上的值也刪掉。
   - 資料表：`npm run db:generate` 產生的 migration 手動去掉 DROP，這一版只是程式不再讀寫；`seedEverything` 留著這張表的那幾筆（表與外鍵都還在）。
   - 只有它用的圖示、樣式（`web/*.css`、`globals.css` 引入它們的那幾行、`MODULE_CSS_PREFIXES` 與 `SHARED_IN_GLOBALS` 裡它的那幾條）與 `ModuleAccent`、使用聲明、[模組設定與使用](modules.md)、[密鑰管理](secrets.md)、這頁的排程表與資料表、CHANGELOG。
2. **下一版（舊程式不再上線之後）：刪資料表**
   - migration 手寫 `DROP TABLE`，在 `migrations.integration.test.ts` 明列允許；`seedEverything` 拿掉這張表的那幾筆。
   - 留著也沒關係的：瀏覽器裡 `allhub:<id>:` 的偏好、這個模組的通知（14 天後清掉）、`core_rate_limits` 的認領與冷卻（一天後清掉）。
