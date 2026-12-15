# 架構

這頁說明程式碼結構、架構規則、資料表、排程、資料保留、快取與安全，以及怎麼新增與移除模組。寫程式時要遵守的規則：每次都要知道的在 [CLAUDE.md](../CLAUDE.md)，詳細規則照主題放在 `.claude/rules/`（讀寫相關的檔案時才載入），各模組的注意事項在模組資料夾的 `CLAUDE.md`。

## 程式碼結構

所有程式碼都在 `src/`，根目錄只放設定檔與文件。

```text
src/
├─ app/              Next.js 路由，只轉接到 core 或模組
├─ core/             共用基礎（不依賴任何模組）
│  ├─ admin/         管理頁（只有站長）：系統健康、使用者表格與面板、邀請連結、公告
│  ├─ auth/          帳號、登入／註冊／帳號頁、邀請、次數限制、session
│  ├─ db/            資料庫連線、core 的資料表、migrations
│  ├─ notifications/ 通知中心：鈴鐺、提示卡片、通知頁、輪詢 API
│  ├─ ui/            共用元件與圖示、首頁的排版與卡片外框、使用聲明（/terms）
│  └─ env.ts、cron.ts、cache.ts、crypto.ts、notify.ts…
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
└─ proxy.ts          擋未登入的請求
```

## 架構規則

這些規則由 `src/__tests__/architecture.test.ts` 自動檢查，`npm test` 時會跑：

- **模組彼此獨立**：模組不能 import 其他模組、模組清單或 `src/app`；`core` 也不能 import 模組。
- **依賴只能往下**：模組內是 `web → service → data → lib`。`web` 只能 `import type` data 的型別，不能直接存取資料庫，也不直接用會寫資料庫的 `core/notify`、`core/cooldown`、`core/auth/attempts`（經過 service）；`service`、`data`、`lib` 不碰登入（`@/core/auth`、`next/headers`），使用者 id 由 `web` 傳進來。
- **`dev/` 只給測試**：模組的 `dev/`（假外部服務、測試共用的 fixture）只有測試能 import；fixture 自己只用同模組的 `lib`、`data`（寫假資料要用資料表物件）與 `src/dev` 的測試輔助。
- **模組 id 一致**：`info.ts` 的 `id`、通知與 log 的 `module`、認領與冷卻的 scope（`<id>:種類`）、瀏覽器偏好的 key（`allhub:<id>:…`）都用資料夾名稱。
- **Server Action 先確認登入與權限**：`"use server"` 檔的每個 export，第一個敘述是 `await requireSession()`、`await requireOwner()` 或模組的 `await requireModule("<模組 id>")`（id 要跟資料夾一樣）；不用登入的只有登入、註冊、重設密碼、登出。模組的 web 層一律用 `requireModule`，頁面與首頁卡片也是；回應登入者的 Route Handler 要有 `canUseModule()`。
- **`src/app` 只做轉接**：
  - 頁面只 render 模組 `web/pages/` 或 core 的頁面元件。
  - route handler 只轉接，例如 `export { GET } from …`；排程的 `api/cron/hourly` 與 `api/cron/[task]` 例外，把模組的排程與模組清單交給 core 的 `runDueCrons()`、`runCron()`（core 不能 import 模組清單）。
  - 測試檢查的是 `src/app` 只透過模組的 `info`、`cron`、`web/pages`、`web/routes` 使用模組；core 只用頁面元件、route handler、排程、robots、外觀與登入檢查（測試裡的允許清單）。
- **首頁卡片**：每個模組的首頁卡片放在自己的 `web/pages/home-card.tsx`，由 `src/app/(main)/page.tsx` 組合後交給 core 的 `HomePage` 排版（core 不 import 模組）；每張卡片都要組合到首頁。要放進最上面「今天要注意」的事放在 `web/pages/home-notices.tsx`（回傳 `NoticeItem`，沒有事就是空的），一樣由那個頁面組合，傳給 `notices`。只有首頁卡片、沒有自己頁面的模組（例如提醒與倒數）在 `info.ts` 設 `homeOnly: true`，導覽列與首頁的模組入口就不列出它，卡片標題列也不放連結。
- **資料表的位置**：只能定義在 `core/db/schema.ts`（表名以 `core_` 開頭）或模組的 `data/schema.ts`（表名以 `<id>_` 開頭）；每張表都加 `.enableRLS()`（見〈安全〉的資料庫的 RLS）。
- **樣式的位置**：CSS 只有 `src/app/globals.css`、core 的 `src/core/ui/styles/` 與模組 `web/` 底下的檔，後兩種都由 `globals.css` 照固定的順序引入一次（拆檔時比對編譯出來的 CSS 要一字不差）；模組的檔只寫自己前綴的 class（`MODULE_CSS_PREFIXES`）與自己的 `.theme-<id>`，`globals.css` 與 `core/ui/styles` 裡的模組 class 只剩跟 core 或兩個模組共用的幾條（`SHARED_IN_GLOBALS`）。
- **環境變數**：都定義在 `core/env.ts`，順序同 `.env.example`（由 `env.test.ts` 檢查）；其他地方不直接讀 `process.env`（少數例外列在 `.claude/rules/architecture.md`，也由 `architecture.test.ts` 檢查）。
- **其他**：日期時間的顯示一律經 `core/time.ts`（不直接用 `Intl.DateTimeFormat`、`Intl.RelativeTimeFormat`、`toLocale*String`）；`next/image` 一律 `unoptimized`；原生 `<dialog>` 只在 `core/ui/dialog.tsx`；對外請求一律經 `externalFetch()`；測試檔一律是 `.test.ts`（vitest 只跑這種）。
- **快取寫法**：由 `src/__tests__/cache-rules.test.ts` 檢查（見下方〈快取〉）。

## 資料表

各模組的資料依使用者分開：每個人只看得到、改得到自己的資料。依使用者的表都有 `user_id`（不能是空的），外鍵指向 `core_users`，刪除帳號時一起刪除（`on delete cascade`）；共用的表不屬於任何人。

| 資料表 | 依使用者／共用 | 內容 | 保留 |
|---|---|---|---|
| `core_users` | — | 帳號、暱稱、頭像、角色、停用、登入失敗次數 | 永久 |
| `core_avatar_images` | 依使用者 | 上傳的頭像（縮成 256×256 的 JPEG），每人一張 | 換照片或改用範例時刪掉舊的，刪除帳號時一起刪 |
| `core_module_denials` | 依使用者 | 模組權限：只記這個人不能用的模組，預設全部能用 | 永久 |
| `core_invites` | 依使用者（建立者） | 邀請，只存雜湊；`denied_modules` 記用這個連結註冊的人不能用的功能 | 到期或撤銷超過 30 天刪除，刪除帳號時一起刪 |
| `core_rate_limits` | — | 註冊、邀請碼與星穹鐵道、絕區零帳號密碼登入的嘗試次數、用過的驗證碼 nonce 的雜湊、手動同步與續訂、HoYoLAB 換新登入的冷卻時間（帳號 id 的雜湊）、星穹鐵道與天氣的提醒發過了沒（遊戲帳號與期別、帳號 id 與日期的雜湊） | 一小時／一天 |
| `core_notifications` | 依使用者（收件人） | 網站通知 | 14 天 |
| `travel_trips` | 共用（成員） | 旅程：名稱、目的地、日期、群組連結的開關與代數 | 回程 7 天後 |
| `travel_members` | 依使用者 | 誰在哪一趟旅程，最早加入的人是建立者 | 跟著旅程，刪除帳號時一起刪 |
| `travel_items` | 共用（成員） | 想去的點與每天的行程：順序、分鐘數、地圖連結；時間不存，由順序算出來 | 跟著旅程 |
| `travel_comments` | 依使用者（作者） | 行程項目的留言 | 跟著旅程，刪除帳號時一起刪 |
| `travel_checks` | 共用（成員） | 出發前清單 | 跟著旅程 |
| `travel_expenses` | 共用（成員），記下誰付 | 分帳的一筆：項目、金額、貨幣、匯率、日期、類別與怎麼分。換算後的台幣不存，用時才算 | 跟著旅程，付的人（付最多的那位）刪除帳號時一起刪 |
| `travel_expense_shares` | 依使用者 | 一筆帳由哪些人分，照比例的份數或照金額的金額 | 跟著那筆帳，刪除帳號時一起刪 |
| `travel_expense_payers` | 依使用者 | 好幾個人一起付的一筆，每人刷了多少（一個人付時沒有列） | 跟著那筆帳，刪除帳號時一起刪 |
| `travel_settlements` | 依使用者（給的人與收的人） | 按過「已結清」的金額，復原就是刪掉 | 跟著旅程，刪除帳號時一起刪 |
| `core_announcements` | — | 站長的公告：種類、標題、內文、開始與結束時間、是否置頂到跑馬燈 | 結束超過 30 天自動刪除，沒寫結束時間的留到站長刪除 |
| `core_push_subscriptions` | 依使用者 | 開了手機通知的手機：推送服務的網址與加密用的金鑰，每人最多 5 支 | 推送服務說失效、關掉手機通知、登出、改密碼、登出其他裝置、重設密碼、被站長停用、CLI 的 `passwd` 或刪除帳號時刪 |
| `core_push_mutes` | 跟著手機 | 這支手機關掉的模組，只記關掉的 | 跟著手機 |
| `core_cron_status` | — | 每個排程最後一次的結果，只更新不新增，只有站長看得到 | 一直留著，一個排程一列 |
| `core_service_status` | — | 每個外部服務最後一次成功與失敗，只更新不新增，只有站長看得到 | 一直留著，一個服務一列 |
| `core_audit_logs` | — | 操作紀錄：帳號名稱、IP 位址、功能、操作、對象、結果與批次編號，只有站長看得到；`actor_id` 不設外鍵，刪除帳號後留到期滿 | 7 天 |
| `twitch_follows` | 依使用者 | 追蹤的主播、通知開關 | 永久 |
| `twitch_streamers` | 共用 | 主播與 EventSub 訂閱（同一位主播只訂閱一次） | 沒有人追蹤時刪除 |
| `twitch_stream_events` | 共用 | 開台紀錄（只顯示給追蹤那位主播的人；關台不再寫，舊的關台列讀取時濾掉） | 14 天 |
| `youtube_follows` | 依使用者 | 追蹤的頻道、通知開關 | 永久 |
| `youtube_channels` | 共用 | 頻道與 WebSub 訂閱（同一個頻道只訂閱一次） | 沒有人追蹤時刪除 |
| `youtube_videos` | 共用 | 影片（每個人看自己追蹤頻道的最新 20 支） | 見〈資料保留〉 |
| `youtube_settings` | 依使用者 | 翻譯設定 | 永久 |
| `youtube_ai_keys` | 依使用者 | 每人每家 AI 一列：加密的 API Key 與模型 | 永久 |
| `youtube_translations` | 共用 | 翻譯好的字幕；記下發起人（刪除帳號時改成 null）與發起時的專有名詞表 | 永久（影片被清掉、頻道被刪除時都不刪） |
| `youtube_saved_videos` | 依使用者 | 保留的影片（每人最多 15 部：手動保留，或按過翻譯時自動加入；滿了先擠掉最舊的自動項目），存標題與頻道名稱的快照，跟影片表沒有外鍵 | 永久，直到自己移除或刪除帳號 |
| `starrail_accounts` | 依使用者 | 連結的 HoYoLAB 帳號、加密的 cookie（UID 全站唯一）、開拓力提醒門檻、自動兌換與提醒的開關 | 永久 |
| `starrail_checkin_logs` | 跟著帳號 | 簽到紀錄 | 14 天 |
| `starrail_redeem_codes` | 跟著帳號 | 自動兌換試過的兌換碼（社群公開的碼）與結果，試過的不再送出 | 永久，移除帳號時一起刪 |
| `zzz_accounts` | 依使用者 | 絕區零連結的 HoYoLAB 帳號、加密的 cookie（UID 全站唯一，跟星穹鐵道分開）、電量提醒的門檻與這一輪提醒過了沒、自動兌換的開關 | 永久 |
| `zzz_redeem_codes` | 跟著帳號 | 絕區零自動兌換試過的兌換碼（社群公開的碼）與結果，試過的不再送出 | 永久，移除帳號時一起刪 |
| `savings_accounts` | 依使用者 | 理財的帳戶：自己取的名稱、類型（存款、投資、信用卡）、用途文字、起始餘額、每月規劃、目標；信用卡的結帳日、扣款帳戶、自動扣繳與卡面顏色。不存帳號、卡號 | 永久 |
| `savings_categories` | 依使用者 | 收入、支出的分類與圖示，支出分類的每月預算 | 永久 |
| `savings_transactions` | 依使用者 | 收入、支出、轉帳與調整（更新餘額、帳單差額）；買賣持股、確認固定收支記下的也在這裡，買賣另外存交割日 `settle_date`（存款到交割日才算，定期定額先扣款時早於成交日），定期定額多扣的退款是另一筆，用 `refund_of_id` 連到那筆買進 | 永久（刪除帳戶時，跟它有關的紀錄一起刪） |
| `savings_recurring` | 依使用者 | 固定收支：每幾個月一次、遇假日提前或延後（定期定額一律延後）；薪水與定期定額到期請你確認，其他的（含訂閱）到期自動記帳 | 永久 |
| `savings_holdings` | 依使用者 | 投資帳戶的持股：代號、名稱、目前股數與總成本 | 永久（刪除投資帳戶時一起刪） |
| `savings_card_bills` | 依使用者 | 信用卡帳單：結帳日、截止日（照帳單填的）與金額 | 每張卡留最新 5 張 |
| `savings_asset_days` | 依使用者 | 資產走勢每天的投資市值（每人每天一列，排程每天記下前一天的；存款照紀錄回推，不存）；投資頁的每月回顧也用它算月初與月底市值，只能回顧還有記錄的月份 | 90 天 |
| `weather_settings` | 依使用者 | 天氣卡片選的縣市、早上的下雨通知與天氣警特報通知的開關（每人一列，開關預設開） | 永久 |
| `weather_places` | 依使用者 | 天氣頁的城市：台灣的縣市，或國外城市的名稱、國家、座標與時區（每人最多 10 個） | 永久 |
| `transit_routes` | 依使用者 | 交通的常用路線：交通工具、起訖站（公車是路線、站牌與方向）、有沒有追蹤（每人最多 12 條） | 永久 |
| `reminders_items` | 依使用者 | 提醒與倒數：標題、日期（台北時間）、提前幾天開始通知、重複方式 | 不重複的日期過了隔天早上刪除，重複的留到自己刪 |
| `korean_cards` | 依使用者 | 韓文學習每張學過的卡（卡片 id 是韓國語基礎辭典的詞條編號）：學習階段、間隔、熟練度、次數、下次到期與最後作答的時間 | 永久 |
| `korean_progress` | 依使用者 | 韓文學習的課、跟讀、TOPIK 練習與寫作的進度（item id 是 `lesson:<課 id>`、`shadow:<組 id>`、TOPIK 題型練習 `topik:<題型>`、模擬考每題 `topik:<卷>:<題目>` 與最高分 `topik:<卷>:best-listen`／`best-read`、寫作的自評 `write:<題目>`、字數 `write:<題目>:len` 與模擬寫作的字數 `write:mock:<題目>`）：課的最高分、跟讀最近一次的自評、題型練習最近一次的答對率、模擬考每題最近一次選了第幾個與總分最高那一次的聽力與閱讀、寫作每一題最近一次的自評與字數、次數、第一次及格或練完的時間與最後一次練習的時間 | 永久 |
| `korean_settings` | 依使用者 | 每日新單字、連續天數與最長紀錄、最後一次學習的台北日期（每人一列，第一次存檔或改設定時才建） | 永久 |
| `korean_days` | 依使用者 | 每天複習幾題、學了幾個新單字、上完幾課、練完幾組跟讀與 TOPIK 的練習和模擬考、自評了幾題寫作（`lessons` 一起算，每人每天一列） | 400 天，同步時順便刪自己更早的 |

- **擁有權**：Server Action、頁面與 Route Handler 都用登入者的 id 呼叫 service，service 的 SQL 同時比對 `user_id`，別人的 id 一律當作不存在。例外是 YouTube 的翻譯：所有人共用，字幕下載也不檢查擁有權。
  - 續翻用觀看者自己的 API Key；別人發起、還沒翻完的翻譯不會自動用他的 Key 接著翻，要他在觀看頁按「用我的 API Key 繼續翻譯」。
  - 只有字幕內容的問題（AI 輸出格式不對、模型拒絕翻譯）才把共用的翻譯標成失敗；觀看者自己的金鑰、額度、頻率限制或連線錯誤只回給他，翻譯維持排隊中，別人看不到。
  - 只有發起人或站長能重新翻譯或換字幕。
- **擁有者一定有值**：多人化部署時舊程式寫的、沒有擁有者的列，v0.1.8 的 migration 刪掉之後把 `user_id` 改成 NOT NULL（見 [部署 › 之後的部署](deploy.md#之後的部署)）。可以是 null 的只有共用翻譯的發起人（發起人刪除帳號後）。

## 排程

Vercel Cron 每個 UTC 小時呼叫一次 `GET /api/cron/hourly`，由它跑這個小時該跑的排程；手動跑一個用 `GET /api/cron/<排程>`。兩個都要帶 `Authorization: Bearer <CRON_SECRET>`。

| 排程 | 做什麼 | 時間（台北，大約） | 由誰呼叫 |
|---|---|---|---|
| `starrail:checkin` | 每日簽到（同一個 HoYoLAB 帳號只簽一次；不同的 HoYoLAB 帳號同時 3 個，開始 3 分鐘後不開始新的，沒輪到的當天沒簽，摘要寫出剩幾個，系統狀態頁標成要注意） | 每天 0 點（開拓力之前） | Vercel Cron |
| `starrail:stamina` | 查每個帳號的便箋：開拓力兩小時內會達到門檻就提醒（每 6 分鐘回 1 點，兩小時 20 點）；提醒開著的帳號，每日實訓（晚上 9 點後）、每週內容（週日傍晚 6 點後）沒做完時提醒，傍晚 6 點後再查活動日曆，終局挑戰剩 1～2 天還沒拿滿時提醒（時間照遊戲伺服器當地）；不同的 HoYoLAB 帳號同時查 3 個，開始 3 分鐘後不開始新的，沒輪到的下一輪再查（摘要寫出剩幾個，系統狀態頁標成要注意） | 每小時 | Vercel Cron |
| `savings:recurring` | 補記到今天為止該自動記的固定收支（排程漏跑的期別會補上，最多 12 期；停用的使用者、停用的帳戶與固定收支略過）；寄到期通知（要確認的固定收支，也就是薪水與定期定額，到期當天、信用卡結帳隔天還沒填帳單、帳單截止前 3 天還沒繳清）；每張信用卡只留最新 5 張帳單 | 每天 0 點 | Vercel Cron |
| `savings:trend` | 資產走勢：記下前一天的投資市值，清掉 90 天以前的（持股照收盤價，同一天重跑覆蓋那一列；有一檔讀不到收盤價的人當天略過；停用的使用者略過；收盤價讀不到時系統狀態的「收盤價」亮紅燈） | 每天 0 點（固定收支之後） | Vercel Cron |
| `zzz:checkin` | 絕區零每日簽到（同一個 HoYoLAB 帳號只簽一次；同時 3 個、開始 3 分鐘後不開始新的，同星穹鐵道；結果寄網站通知，全都已簽過不寄） | 每天 1 點 | Vercel Cron |
| `zzz:reencrypt` | 每個人絕區零的 HoYoLAB cookie 改用目前的金鑰加密 | 每天 1 點（簽到之後） | Vercel Cron |
| `twitch:cleanup` | 刪除超過 14 天的開台紀錄 | 每天 2 點 | Vercel Cron |
| `youtube:cleanup` | 對照每個有人追蹤的頻道的 RSS 刪掉 Shorts，RSS 裡沒有、還在清單上的再逐支確認（每次最多 50 支；同時 4 個請求、合計最多 60 秒，超過的隔天再試），再刪除不在任何人最新 20 支裡、發布超過 48 小時的影片（翻譯不刪） | 每天 2 點 | Vercel Cron |
| `starrail:cleanup` | 刪除超過 14 天的簽到紀錄 | 每天 2 點（開拓力之後） | Vercel Cron |
| `starrail:reencrypt` | 每個人的 HoYoLAB cookie 改用目前的金鑰加密 | 每天 3 點（開拓力之後） | Vercel Cron |
| `youtube:reencrypt` | 每個人的 AI API Key 改用目前的金鑰加密 | 每天 3 點 | Vercel Cron |
| `twitch:sync` | 檢查並補建 EventSub 訂閱；刪掉沒有人追蹤的主播與它的訂閱 | 每天 4 點 | Vercel Cron |
| `youtube:renew` | 續訂快到期的 WebSub 訂閱；取消並刪掉沒有人追蹤的頻道 | 每天 4 點 | Vercel Cron |
| `notifications:cleanup` | 刪除超過 14 天的網站通知、結束超過 30 天的公告，與到期或撤銷超過 30 天的邀請（不另外登記排程） | 每天 5 點 | Vercel Cron |
| `audit:cleanup` | 刪除超過 7 天的操作紀錄 | 每天 4 點 | Vercel Cron |
| `travel:cleanup` | 刪除回程超過 7 天的旅程與沒有成員的旅程 | 每天 3 點 | Vercel Cron |
| `weather:rain` | 開著下雨通知的人，選的縣市今天白天或今晚的降雨機率 50% 以上時提醒帶傘（全台的預報一次讀；每人每天最多一則，重送不會重寄；停用的使用者略過；沒設定氣象署的授權碼時不做） | 每天 6 點 | Vercel Cron |
| `reminders:daily` | 寄今天到期與提前那天的提醒（同一天重跑不重複），再刪掉日期過了的項目；中午那一次補寄早上沒寄出去的，也涵蓋早上才新增的；停用的使用者不寄也不刪 | 每天 7 點、12 點 | Vercel Cron |
| `starrail:redeem` | 替打開自動兌換的帳號，兌換社群兌換碼清單上還沒試過的碼（清單最多 50 個；每次約 30 秒、同一個 HoYoLAB 帳號每 6 秒一個，剩下的隔天再試；成功時通知） | 每天 12 點（開拓力之後） | Vercel Cron |
| `zzz:redeem` | 絕區零的自動兌換，做法同 `starrail:redeem`（清單是 hoyo-codes 的 `game=nap`） | 每天 13 點 | Vercel Cron |
| `zzz:battery` | 查每個絕區零帳號的便箋：下一次檢查前電量會到門檻（預設上限減 20）就提醒，同一輪只提醒一次；同時 3 個、開始 3 分鐘後不開始新的 | 每兩小時（台北雙數點） | Vercel Cron |
| `weather:warnings` | 開著警特報通知的人，選的縣市有天氣特報或警報時通知（全台一次讀；同一縣市同一種特報每人每天最多一則，一天從台北 6 點算起；結束時間已過的不寄；停用的使用者略過） | 每小時 | Vercel Cron |

**Vercel Cron**

- Hobby 方案每一條排程一天最多跑一次，而且只保證在設定的那個小時內執行（例如 `0 16 * * *` 是 UTC 16:00 到 16:59 之間）；每個專案最多 100 條。所以 `vercel.json` 固定只有 24 條：每個 UTC 小時整點一條，都呼叫 `/api/cron/hourly`，排程再多也不會變（`src/modules/__tests__/cron.test.ts` 檢查）。
- 每個排程在哪幾個 UTC 小時跑寫在模組 `info.ts` 的 `crons`（`hours`，每小時的用 `EVERY_HOUR`；core 自己的在 `core/cron.ts`），只有這一份。表格裡的台北時間是 UTC 加 8 小時，「0 點」就是台北 0 點到 0 點 59 分之間的某個時候。
- `/api/cron/hourly`（`core/cron.ts` 的 `runDueCrons()`）照現在的 UTC 小時挑出 `hours` 有這個小時的排程：同一個模組的照 `info.ts` 的順序一個接一個跑（例如 UTC 16 點先 `savings:recurring` 再 `savings:trend`、先 `starrail:checkin` 再 `starrail:stamina`），不同模組與 core 的同時跑；一個排程失敗或丟錯不影響其他排程，回應是每個排程的摘要 `{"results":{…}}`。
- 每個排程跑完各自把結果寫進 `core_cron_status`（一個排程一列，蓋掉上一次），站長在 `/admin/status` 看；摘要不能寫憑證、原始錯誤與成員的資料。
- 每個小時跑哪些（UTC，括號是台北）：

  | UTC | 排程 |
  |---|---|
  | 每個小時 | `starrail:stamina`、`weather:warnings` |
  | 4（12 點） | 再加 `starrail:redeem`（開拓力之後）、`reminders:daily` |
  | 16（0 點） | 再加 `starrail:checkin`（開拓力之前）、`savings:recurring` → `savings:trend` |
  | 18（2 點） | 再加 `starrail:cleanup`（開拓力之後）、`twitch:cleanup`、`youtube:cleanup` |
  | 19（3 點） | 再加 `starrail:reencrypt`（開拓力之後）、`youtube:reencrypt`、`travel:cleanup` |
  | 20（4 點） | 再加 `twitch:sync`、`youtube:renew`、`audit:cleanup` |
  | 21（5 點） | 再加 `notifications:cleanup` |
  | 22（6 點） | 再加 `weather:rain`（警特報之前） |
  | 23（7 點） | 再加 `reminders:daily` |

- 時間上限：route 沒有設 `maxDuration`，用的是 Fluid compute 的預設（Hobby 300 秒），同一個小時的排程共用這 300 秒，所以 Fluid compute 要開著（新專案預設開啟，見 [部署](deploy.md#2-vercel匯入-repo填環境變數)）。
  - 每次呼叫一開始算出一個共用的 deadline（開始後 220 秒，`core/cron.ts` 的 `INVOCATION_BUDGET_MS`），交給每個排程（`CronTask` 的 `context`，手動跑一個也一樣）。220 秒的由來：過了 deadline 只是不開始新的，已經送出的最慢一個 HoYoLAB 帳號約 60 秒（便箋、換新、重讀與活動日曆各等 15 秒），再留 20 秒給資料庫逾時、寫結果與通知，合計在 300 秒內。
  - 有自己時間上限的排程用 `core/concurrency.ts` 的 `cronDeadline(自己的上限, context)`，取自己的與這次呼叫的比較早的那個：`starrail:checkin`、`starrail:stamina`（各自 180 秒）、`starrail:redeem`（兌換 30 秒；開始時這次呼叫的時間已經用完就連清單都不讀）、`youtube:renew`（120 秒）、`youtube:cleanup`（Shorts 60 秒）。排在同一個模組前面的排程用掉多少，後面的就少多少，時間到了只是不開始新的帳號、頻道或兌換碼，沒輪到的照舊留給下一輪或明天，摘要寫出剩幾個。自己的上限都比 220 秒短，所以單獨跑、或排在第一個時跟以前一樣。
  - 照程式裡的上限估算最壞的情況：最久的是 UTC 16 點（台北 0 點）的星穹鐵道先簽到再查開拓力，與 UTC 4 點（台北 12 點）的開拓力加自動兌換：220 秒後都不開始新的，加上最後一個帳號約 60 秒，約 280 秒，再加幾秒寫結果與通知，在 300 秒內。代價是簽到用掉大部分時間時，那個小時的開拓力只查得到一部分帳號（系統狀態頁標成要注意，下一個小時照常查）。自動兌換開始時還沒到 deadline 的話，讀清單（最多 5 秒）與換新 cookie（每個 HoYoLAB 帳號最多 15 秒）不算在內，帳號多時可能再多幾十秒。其他：`youtube:renew` 約 2 分 15 秒、`youtube:cleanup` 約 1 分多、`weather:rain`、`weather:warnings` 讀全台資料各最多等 15 秒、`twitch:sync` 沒有時間上限（每個主播最多等 15 秒，主播不多），其他只動資料庫，幾秒內。
  - 被 300 秒上限砍掉時，還沒跑完的排程連結果都記不下來，同一次呼叫裡已經跑完的照樣有紀錄；沒記下來的由之後每個小時開始時的檢查發現它太久沒跑（見下面的通知站長）。
- Vercel 偶爾會漏送或重送同一次排程（[官方說明](https://vercel.com/docs/cron-jobs/manage-cron-jobs#cron-job-delivery-and-idempotency)）：排程都可以重跑，自動記帳與提醒會先認領，同一件事不會做兩次。漏送時那個小時的排程都沒跑，每小時的下一個小時照常，每天的要等隔天或手動補跑。
- **太久沒跑**：`core/cron-schedule.ts` 的 `overdueNote()` 照 `info.ts` 的 `hours` 算出兩次之間最長隔多久（每小時的 1 小時、每天的 24 小時、`reminders:daily` 是 19 小時），超過這個間隔再加 2 小時（Hobby 只保證在那個小時內，前後兩次最多差將近一小時，再多留一小時）就算太久沒跑：每天的是 26 小時、每小時的是 3 小時（只漏一次不算）。系統狀態頁把它標成黃色的「太久沒跑」，寫出多久沒跑與平常多久一次；上次是失敗或部分失敗的維持紅色，一樣寫出多久沒跑。還沒有紀錄的不算（不知道從什麼時候開始）；只能手動跑的（`hours` 是空的）不算。
- **通知站長**（`core/cron-alerts.ts`）：`/api/cron/hourly` 一開始就跟排程同時呼叫 `alertStaleCrons()`，檢查所有排程有沒有太久沒跑，一次呼叫只檢查一次；每個排程跑完丟錯時呼叫 `alertCronFailure()` 寄「排程失敗」。檢查放在開始而不是最後，是因為被 300 秒上限砍掉時最後的程式不會執行；每個小時都會檢查一次，被砍掉的排程超過上面的寬限就會通知（每小時的 3 小時、每天的 26 小時）。手動跑一個排程（`runCron()`）時，跑完呼叫 `alertCronProblems()`：丟錯就寄失敗，再檢查其他排程（剛跑完的自己不算）。收件人是所有沒停用的站長，通知歸在「系統狀態」（模組 id `system`）、連到 `/admin/status`；同一個排程一天（台北日期）最多一則，失敗與太久沒跑共用同一個認領（`core/claim.ts` 的 `sendOnce()`，scope `system:cron`），同時寄也只有一則認領得到；一直沒好時隔天會再提醒。部分失敗不寄，只在系統狀態頁標紅色。檢查出錯只記 log，不影響排程的回應。

**GitHub Actions**

- `cron.yml` 只用來手動執行：在 Actions 頁面按 Run workflow，可以指定任何排程（例如補跑、換金鑰後立刻重新加密）。它需要 GitHub Secrets 的 `HUB_URL` 與 `CRON_SECRET`。公開 repo 的 Actions log 誰都看得到，所以只印 HTTP 狀態碼、不印回應內容；不是 2xx 時 workflow 失敗，排程本身的結果看系統狀態頁。
- 為什麼不用 GitHub 的定時排程：`starrail:stamina` 以前由 `cron.yml` 每 30 分鐘呼叫，但 GitHub 常常略過，實際一天只跑 4–5 次、間隔 3–8 小時，開拓力提醒晚了好幾個小時才到。
- 其他 workflow：
  - `ci.yml`：在 PR 與 main 上同時跑兩個工作：測試分成三份同時跑（`--pool=forks`，一份失敗時其他份照跑），另一個依序跑 lint、建置、型別檢查（各自最多 15 分鐘）。
  - `db-migrate.yml`：main 的 migration 有變動或手動執行時，套用 migration。

**手動執行**

- 指令：`curl -H "Authorization: Bearer $CRON_SECRET" https://<網址>/api/cron/<排程>`，一次跑一個排程，時段不用對（`hours` 只決定 `/api/cron/hourly` 什麼時候跑它）。
- 回應格式是 `{"results":{…}}`。失敗時只寫「失敗（詳見伺服器 log）」。
- 密鑰錯誤回 401；排程名稱錯誤回 404，並列出所有排程。只認登記過的排程名稱，`constructor`、`toString` 這類名稱也回 404。`/api/cron/hourly` 也可以手動呼叫，跑的是現在這個 UTC 小時該跑的全部。
- `weather:rain` 要補跑請在台北 6 點以後：每人每天只寄一則（照台北的日期），6 點前跑看的是還沒過完的今晚（前一天 18 點開始）與今天白天，寄了之後 6 點的排程就不會再寄。

## 資料保留

- **14 天後清掉**（由上面的 cleanup 排程刪除）：開台紀錄、簽到紀錄、網站通知。
- **系統狀態**：只更新不新增，排程與外部服務各一列，資料量不會長大，所以沒有清理排程。
- **YouTube 影片：每人只看最新 20 支**。`youtube:cleanup` 刪掉不在任何人最新 20 支裡、而且發布超過 48 小時的影片；那支影片的翻譯不刪。
  - 為什麼不再用 14 天：更新少的頻道過了 14 天清單就會變空，還在別人清單裡的影片也會被刪；用「最新 20 支」清單永遠是滿的，資料量也有上限（最多約 20 × 人數支）。
  - 為什麼留 48 小時：hub 在影片發布 24 小時內重送時要找得到原本那一列，才不會重複通知。
  - Shorts 不留：`youtube:cleanup` 先對照每個有人追蹤的頻道的 RSS，刪掉連結是 `/shorts/` 的影片（翻譯一樣不刪），一般影片才不會被 Shorts 擠出最新 20 支。
    - RSS 只有最新十幾支：RSS 裡沒有、還在某人最新 20 支裡的影片（這個規則上線前存進來的、推送時確認不了的）再逐支請求 `/shorts/<id>` 確認，新的先、每次最多 50 支，刪掉 Shorts 後往前補進清單的也一起確認；確認不了的當一般影片留著，隔天再試。資料表沒有記號記住確認過的一般影片，每天都會再問一次，所以有上限；清單上 RSS 裡沒有的超過 50 支時，每天問的都是最新的 50 支，更舊的要等掉出最新 20 支才會清掉。
    - 讀 RSS 與逐支確認都是同時 4 個、每個最多等 5 秒，兩者合計最多 60 秒，超過就略過剩下的（排程結果寫出略過幾個頻道、還有幾支沒確認）；RSS 讀不到的頻道隔天再讀，它還在清單上的影片當天就改成逐支確認（算在 50 支裡）。這一步出錯或超過時間都不擋後面「最新 20 支」的刪除，排程不會因為 YouTube 慢而被 Vercel 中斷。
    - 已經發過通知、發布不到 48 小時的 Shorts 先留著（推送時沒確認到是 Shorts 而通知了），理由同上：hub 重送時才不會重複通知。這段期間它不算進最新 20 支，最舊的一般影片不會因此被刪掉。
- **翻譯好的字幕永久保留**：影片被清掉、頻道沒有人追蹤而被刪除時都不刪（翻譯表跟影片表、頻道表沒有外鍵），花錢翻好的字幕重看不用再付費。
- **保留的影片**：每人最多 15 部，滿了時先擠掉最舊的自動項目（按過翻譯時加入的），沒有清理排程；影片被清掉、頻道沒有人追蹤時都不刪（跟影片表沒有外鍵），自己移除或刪除帳號時才刪。移除不影響共用的翻譯。
- **旅遊的分帳**：跟著旅程，回程 7 天後由 `travel:cleanup` 一起刪掉。
- **永久保留**：追蹤名單、保留的影片、翻譯設定與加密的 API Key、連結的 HoYoLAB 帳號與自動兌換試過的兌換碼、理財的帳戶、分類、紀錄、固定收支、持股（信用卡帳單見下一條，資產走勢每天的投資市值只留 90 天）、天氣選的縣市與下雨通知的開關。刪除帳號時，這些連同他的網站通知與簽到紀錄一起刪除。
- **信用卡帳單：每張卡只留最新 5 張**。`savings:recurring` 每天清掉更舊的；填帳單時補的那一筆紀錄留著，餘額不會變。
- **提醒與倒數**：不重複的日期當天還在，隔天早上由 `reminders:daily` 刪掉，排程跑之前畫面就不顯示了；重複的留到自己刪。停用的使用者不刪，恢復後的下一次排程才刪。
- **韓文學習每天的學習量**（`korean_days`）：留 400 天，不加排程，每次存檔時在同一個交易裡順便刪掉自己更早的；停用的人不會存檔，資料凍結，恢復後下一次存檔才清。學過的卡、課、跟讀、TOPIK 練習與寫作的進度與設定永久保留（模擬考每一份只留最近一次的作答與最高分，寫作每一題只留最近一次的自評與字數）；跟讀的錄音與語音辨識的結果不存，寫作的文章只存在使用者自己的瀏覽器。
- **共用、刪除帳號後留下**：翻譯好的字幕（發起人改成 null，發起時的專有名詞表也留在翻譯裡）；主播與頻道在沒有人追蹤時，由取消追蹤的最後一個人或每天的 `twitch:sync`、`youtube:renew` 刪掉。
- **不存**：畫面上即時讀的外部資料（最新的頭像、直播的觀看人數與預覽圖、遊戲封面、觀看頁的影片資訊、即時便箋、星穹鐵道的遊戲頭像、角色、開拓月曆、活動日曆、終局戰績、絕區零的戰績首頁、代理人、簽到狀態與獎勵、證交所與櫃買中心的收盤價、天氣預報、警特報與空氣品質、TDX 的車站、時刻表、票價、行車時間與即時資料）只放在快取裡，見下方〈快取〉；手動輸入的兌換碼與兌換結果不存也不快取。會存進資料庫的平台資料是追蹤時存下的主播與頻道名稱和頭像網址、主播有沒有在直播（EventSub 寫入的 `is_live`）、影片的標題與發布時間、連結時查到的星穹鐵道帳號資料（UID、暱稱、伺服器、開拓等級與 cookie 裡的 `ltuid`）與絕區零帳號資料（UID、暱稱、伺服器、繩網等級與 `ltuid`）、兩個遊戲自動兌換試過的兌換碼與結果（只記成功、已兌換、過期、無效這類不會變的）、保留影片時的標題與頻道名稱快照、新增持股時抄下的股票名稱，以及上面列的通知、開台與簽到紀錄、翻譯（使用聲明第四節照這份寫）。圖片由瀏覽器直接向平台的 CDN 載入，網站不轉送也不存（星穹鐵道的元素、命途、屬性小圖示是固定的遊戲素材，內建在 `public/icons/starrail/`）。
- **`core_rate_limits`**：註冊與邀請碼的嘗試次數（IP 只存雜湊，時間窗一小時）、星穹鐵道與絕區零帳號密碼登入的嘗試次數（帳號 id 的雜湊，各自每小時 5 次）、改密碼、登出其他裝置與刪除帳號再輸入密碼的次數（帳號 id 的雜湊，15 分鐘 5 次）、用過的驗證碼 nonce 的雜湊、手動同步與續訂的冷卻時間（帳號 id 的雜湊，60 秒）、HoYoLAB 換新登入的冷卻時間（帳號 id 與 HoYoLAB 帳號 id 的雜湊，60 秒）、星穹鐵道的提醒與自動兌換的 cookie 通知發過了沒（遊戲帳號與期別的雜湊，避免同一件事提醒兩次）、天氣的下雨提醒與警特報今天寄過了沒（帳號 id、日期與特報種類的雜湊）、提醒與倒數今天寄過了沒（項目 id 與日期的雜湊）、排程異常今天通知過站長沒（排程名稱與日期的雜湊）。超過一天的紀錄會在下一次有人登入、註冊、按同步或續訂、排程發提醒時順便刪除，不另外排程。

## 快取

- **快取範圍**：頁面與鈴鐺讀的資料都有快取，在 Vercel 上用的是 Runtime Cache。
- **自動失效**：網站上的修改、webhook 與排程寫入資料時，會讓對應的快取失效。所以重新整理頁面時，通常只查一次資料庫（用來確認登入）。
- **外部資料**：畫面上即時讀的外部資料不存資料庫，只放快取（追蹤、連結、保留時存下的平台資料見上方〈資料保留〉的「不存」），效期依資料變動的頻率：
  | 資料 | 效期 | profile |
  |---|---|---|
  | Twitch 直播狀態、觀看人數、預覽圖 | 最多 2 分鐘 | `live` |
  | Twitch 主播的開台時間表 | 15 分鐘重讀，最多 6 小時 | `schedule` |
  | TDX 的即時到站與誤點 | 最多 1 分鐘 | `board` |
  | HoYoLAB 即時便箋；絕區零今天簽了沒 | 最多 5 分鐘 | `external` |
  | 氣象署的天氣警特報 | 一分鐘重讀，最多一小時 | `warnings` |
  | 環境部的空氣品質 | 15 分鐘重讀，最多一小時 | `air` |
  | HoYoLAB 角色、開拓月曆、活動日曆、終局戰績、躍遷紀錄；絕區零的戰績首頁、代理人與簽到獎勵 | 15 分鐘重讀，最多 6 小時 | `hoyolab` |
  | TDX 的公車班距 | 最多 30 分鐘 | `records` |
  | 氣象署的天氣預報、一週與每小時預報；Open-Meteo 的一週預報 | 15 分鐘重讀，最多 6 小時 | `forecast` |
  | TDX 的時刻表 | 半天重讀，最多一天 | `timetable` |
  | 證交所與櫃買中心的收盤價（一天更新一次）；最新的匯率 | 每小時重讀，最多 6 小時 | `quotes` |
  | Twitch 頭像、離線橫幅、遊戲封面；YouTube 頻道頭像、影片資訊；HoYoLAB 遊戲頭像；TDX 的公車站牌、票價與捷運的行車時間 | 最多一天 | `avatar` |
  | TDX 的車站與捷運路線；過去日期的匯率 | 一天重讀、最多 30 天 | `stations` |
  - 讀不到（被擋、出錯、資料不公開）時只快取幾分鐘，之後再試；收盤價只讀到其中一個來源時也一樣。
  - EventSub 收到開台或關台時，直播狀態跟著重抓；重新連結 HoYoLAB 帳號、cookie 失效的標記改變時，HoYoLAB 的資料跟著重抓。每小時的開拓力排程沒改到帳號就不會讓它重抓。
  - 資料函式的參數都是明確的識別碼（頻道、主播、遊戲、股票代號；HoYoLAB 是使用者加帳號），頁面只拿自己追蹤的、自己連結的、自己持有的去查；沒有持股時不讀收盤價。
- **依使用者的資料**：快取函式的第一個參數是使用者 id（頁面確認登入後傳進去），每個人各自一份；tag 只到資料表層級，任何人的寫入都讓整張表的快取失效（使用者少，多查幾次資料庫比漏掉失效安全）。翻譯是共用的，所有人讀同一份快取。
- **管理頁**：使用者與邀請清單有快取（`core:users`、`core:invites`），註冊、刪除帳號與管理頁的操作都會讓它失效；登入檢查不快取，每次都查資料庫。用 `npm run account` 建帳號時不會通知快取，清單可能晚一點才出現（重新部署立即生效）。
- **直接改資料庫**：在 Supabase 後台直接改資料時，快取不會知道。
  - 大約一小時後的下一次讀取才會更新；沒人瀏覽的話，最多一天。
  - **重新部署會立即生效。**
- **費用**：Vercel Hobby 不收費，用量可以在 Vercel 後台的 Observability 查看。
- **寫法規則**：`use cache: remote`、cache tag，以及由誰負責讓快取失效，見 `.claude/rules/cache.md`。

## 安全

- **帳號與角色**：
  - `core_users` 的 `role` 是 `owner`（站長）或 `member`（成員），新帳號預設 member。第一個帳號由 `npm run account create` 建立，就是站長；其他人只能用站長的邀請連結註冊，一律是成員。
  - 權限一律以資料庫為準：cookie 只帶使用者 id 與 session 版本，`requireSession()` 每次都查資料庫拿角色；管理頁與它的 Server Action 都呼叫 `requireOwner()`，不是站長就導回首頁。導覽列的「管理」只是不顯示。
  - 模組權限：`core_module_denials` 只記不能用的，站長一律全部能用。`requireModule()` 每次請求都讀資料庫（同一次請求只查一次），不能用的導回首頁、不說原因；直接 POST 被關掉的模組的 Server Action 也一樣被擋。沒權限的模組等於凍結：資料保留，`notify()` 與排程都略過他。
- **邀請制註冊**：
  - 邀請碼是 32 bytes 的亂數，`core_invites` 只存它的 sha256；完整連結只在建立當下的回應裡出現一次：之後的請求不會帶回去，管理頁換到別頁時也會從畫面上清掉。
  - 期限 1／7／30 天、次數 1／5／10 次，可以撤銷。用掉一次是條件式 update（沒撤銷、沒過期、已用次數小於上限才加一），跟建立帳號在同一個交易裡；資料庫另有檢查約束，已用次數不會超過上限。
  - `/register` 是公開頁面：沒有有效的邀請碼就不顯示表單。表單有蜜罐欄位、要勾選同意使用聲明；邀請碼有效時才會告訴對方「帳號已經有人使用」，沒有邀請的人不能拿註冊頁查帳號。
  - 同一個 IP 每小時最多送出 10 次註冊、用錯 10 次邀請碼（到上限後連有效的邀請碼也先不受理）。計數存在 `core_rate_limits`：Vercel 是 serverless，記憶體不共用。IP 用 `SESSION_SECRET` 加料雜湊（HMAC）後才存，只拿到資料庫算不回原本的 IP。
- **圖形驗證碼**（登入與註冊都要）：
  - 5 個不容易看錯的字（沒有 0／O、1／I／L 這類），伺服器用內建的筆畫字型畫成扭曲的 SVG `<path>`，加上干擾線與雜點；原始碼裡沒有 `<text>`，也找不到驗證碼的字元。
  - 圖片從公開的 `/api/auth/captcha` 載入（`no-store`），同時設一個 HttpOnly、SameSite=Strict 的 cookie（production 另加 Secure），裡面只有 nonce、5 分鐘的到期時間與兩個 HMAC，沒有驗證碼本身：一個含答案，另一個不含答案、只涵蓋用途、nonce 與到期時間。HMAC 的金鑰從 `SESSION_SECRET` 衍生，跟 IP 雜湊的金鑰分開。
  - 送出時先驗不含答案的 HMAC：cookie 是偽造的、改過期限或用途就直接拒絕，不會寫資料庫。通過了才記下 nonce（每個只能用一次，答錯也算用掉；雜湊記在 `core_rate_limits`，超過一天的順便刪除），再不分大小寫與空白比對答案。每次送出後都清掉 cookie、換一張新的。
  - 登入在檢查密碼前驗證：答錯不算帳號的鎖定次數（還沒查帳號，也看不出帳號是否存在），只算 IP 的失敗次數。註冊在蜜罐之後驗證。
  - 本機的 E2E 可以用 `DEV_CAPTCHA_CODE` 固定驗證碼，production 一定不會生效。
- **登入**：
  - 帳號加密碼登入，密碼用 scrypt 雜湊；密碼欄位可以用眼睛按鈕切換顯示。設定新密碼時（註冊、改密碼、命令列）要 8 個字元以上，同時有英文大寫與小寫。
  - 錯誤訊息一律是「帳號或密碼錯誤」：帳號不存在、密碼錯誤、帳號鎖定中都一樣，也都會跑一次 scrypt，不透露帳號是否存在。只有密碼正確時才會說明帳號已停用。
- **次數限制**：
  - 同一個 IP 在 15 分鐘內錯 5 次，就鎖 15 分鐘（記憶體，多個執行個體時只是盡力而為）。
  - 同一個帳號連錯 5 次鎖 15 分鐘，之後每連錯 5 次鎖 30、60 分鐘（`core_users` 的 `failed_logins`、`locked_until`，換 IP 也一樣）。每次嘗試先在資料庫占用一次再驗證密碼，同時送出很多請求也只有鎖定前的幾次會被驗證；登入成功、管理頁的「解除鎖定」、用重設密碼連結設好新密碼、`npm run account unlock` 或 `passwd` 會歸零。
  - 在網站上改密碼、登出其他裝置與刪除帳號要輸入目前的密碼，以帳號計算、三個共用，15 分鐘內最多驗 5 次（`core_rate_limits`）：跟登入一樣先在資料庫記一次再驗，同時送出很多請求或換到別的執行個體也多猜不到；密碼對了歸零。偷到 cookie 的人可以故意用掉這 5 次，讓本人 15 分鐘內不能做這三件事（登入不受影響）；這時請站長產生重設密碼連結，偷來的 cookie 會跟著失效。
- **停用與刪除**：
  - 站長可以停用（`disabled_at`）或刪除其他帳號，不能停用或刪除自己。停用後 `requireSession()` 立刻擋下簽章仍有效的 cookie；停用時 session 版本也加一，恢復後停用前的 cookie 不能再用，要重新登入。他所有手機的推播訂閱也一起刪掉（用外洩的 cookie 登記的手機才不會在恢復後繼續收到通知），恢復後要在手機上重新開啟手機通知。
  - 停用等於凍結：排程不用他的 HoYoLAB cookie 簽到、查便箋、發提醒或自動兌換，也不替他自動記固定收支、不處理他的提醒與倒數，`notify()` 也不寫通知給他（被關掉某個模組時，那個模組也照這樣凍結）。資料、追蹤名單與共用的訂閱都保留（他追蹤的主播與頻道不會被當成沒人追蹤而刪掉），恢復後照常運作。
  - 每個人都可以在帳號頁輸入密碼刪除自己的帳號；最後一個（未停用的）站長不能刪除自己。他的邀請、通知、追蹤名單、保留的影片、加密的 API Key 與 HoYoLAB cookie、理財資料由外鍵一起刪除，共用的翻譯留下但不再連到他（見〈資料表〉）。
- **重設密碼連結**（成員忘記密碼時，站長在管理頁產生）：
  - 連結不存資料庫：HMAC-SHA256 簽「使用者 id、`session_version`、到期時間（1 小時）」，金鑰從 `SESSION_SECRET` 加上專用的標籤衍生（跟 session、驗證碼、IP 雜湊各用各的）。改過任何一段、用別的金鑰簽的都無效。
  - 設好新密碼時 `session_version` 加一（條件式 update，要版本還對得上、帳號沒停用），所以連結用過一次就失效，同時送出兩次也只有一次成功；所有裝置的登入一起失效、手機通知取消、登入鎖定解除。改過密碼或被停用（版本也加一）的帳號，舊連結同樣失效。
  - 站長不能替自己或已停用的帳號產生；產生本身不改密碼。`/reset-password` 不用登入，送出每個 IP 每小時 10 次（`core_rate_limits`），成功與失敗都寫進操作紀錄（失敗併成一筆），不記密碼與連結。
  - 取捨：連結收不回來，用掉、過期或帳號版本變了之前都有效；站長要讓它失效可以停用再恢復那個帳號。
- **登入狀態**：cookie 保留 30 天。改密碼後，其他裝置的 cookie 會立刻失效。登出（或被導回登入頁）後，登入頁會整頁重新載入一次：頁面切換時 Next 會把前一個人的頁面藏起來保留狀態，重新載入才不會讓下一個在同一個分頁登入的人看到他打到一半的密碼或表單。
- **登出其他裝置**：帳號頁的「登出其他裝置」要再輸入目前的密碼（次數跟改密碼、刪除帳號共用，15 分鐘內最多驗 5 次）。session 版本加一，這台裝置換發新的 cookie 繼續登入，其他裝置的 cookie（包括被偷走的）立刻失效，其他手機的推播訂閱也刪掉；寫進操作紀錄。
- **手動同步訂閱與續訂**：Twitch 的「同步訂閱」與 YouTube 的「續訂」處理的是共用的訂閱，所有人都能按；回應只說自己追蹤的主播或頻道，不透露全站的數量。每個人 60 秒只能按一次（冷卻時間記在 `core_rate_limits`）。
- **每個操作都再驗證一次**：`proxy.ts` 會擋下未登入的請求，每個 Server Action 與讀資料的元件還會再確認一次登入；不用登入的只有登入、註冊（各自有次數限制與驗證碼）、重設密碼（要有站長產生的連結，有次數限制）、登出（只刪自己的 cookie）、使用聲明與驗證碼圖片。
- **只碰自己的資料**：表單或網址送來的 id 只決定操作哪一筆，service 一律用登入者的 id 比對擁有者；改 id 去操作別人的資料會被當作不存在（每一類都有測試）。
- **公開頁面**：`/login`、`/register`、`/reset-password`、`/terms` 與驗證碼圖片 `/api/auth/captcha` 不用登入（`proxy.ts` 的 matcher 整段比對，`/registerx` 這類路徑照樣要登入）；加到主畫面用的 `/manifest.webmanifest`、`/sw.js`、沒網路時的離線頁 `/offline.html`、`public/icons/`、登入頁的照片 `public/auth-photos/` 與瀏覽器分頁的圖示 `/favicon.ico` 也是，裡面沒有任何人的資料。
- **手機通知**：內容用手機自己的金鑰加密，推送服務（Apple、Google、Mozilla、Microsoft）看不到；鎖定畫面上會被別人看到，所以理財的通知只寫「理財有一件事要處理」。訂閱的網址是瀏覽器送來的，只收推送服務的網域，內部位址一律拒絕。Service Worker 只處理推播與沒網路時的離線頁：快取裡只有離線頁這一張，整頁打開時先走網路、連不上才回離線頁，其他請求不攔，任何回應都不存，換人登入時看不到上一個人的資料。
- **安全標頭**（`next.config.ts` 的 `headers()`，每個回應都有）：
  - 不能被別的網站用 iframe 嵌入（`X-Frame-Options: DENY` 加 CSP 的 `frame-ancestors 'none'`），瀏覽器不猜內容類型（`nosniff`），跨站時只送網域當 referrer（YouTube 嵌入的播放器沒有 referrer 會拒絕播放），用不到的相機、定位這類權限都關掉，麥克風只開給自己的網域（`Permissions-Policy` 的 `microphone=(self)`，韓文學習的跟讀要錄音；跨網域的 iframe 拿不到，站內換頁不會重讀標頭所以全站一起開）。
  - CSP 只有 `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`，不限制腳本：每個請求換 nonce 會讓 Cache Components 的靜態外框不能先給，YouTube 播放器與 Geetest 也要載入外部腳本。頭像與驗證碼圖片的 route 有自己更嚴的 CSP（`default-src 'none'`），設定檔的同名標頭會蓋掉它，所以這兩個不套全站的 CSP。
  - HSTS 由 Vercel 自動加上（自訂網域是 `max-age=63072000`），不另外設。
- **不讓搜尋引擎收錄**：`/robots.txt` 全部 Disallow，每一頁帶 `noindex, nofollow`；登入、註冊與驗證碼圖片另外可以用 Vercel Firewall 限制次數（見 [部署 › 防機器人與被攻擊時](deploy.md#防機器人與被攻擊時)）。
- **外部服務的端點各自驗證**：
  - Twitch EventSub：驗 HMAC-SHA256 簽章。
  - YouTube WebSub：推送驗 HMAC-SHA1 簽章，訂閱確認要帶跟頻道綁定的驗證碼。
  - 排程：要帶 `CRON_SECRET`。
- **加密欄位**：HoYoLAB cookie 與 AI API Key 用 AES-256-GCM 加密後才存，畫面與 log 都不顯示原文。
- **資料庫連線**：網站、db-migrate 與 `npm run account` 連 Supabase 一律加密，只信任 Supabase 的根憑證並驗證主機名稱（`core/db/tls.ts`），連線字串不用加 `sslmode`；本機（`localhost`、`127.0.0.1`、`::1`）不加密，其他主機用系統的 CA 驗證。打開 Supabase 的強制加密與根憑證到期見 [部署 › 資料庫連線的加密](deploy.md#資料庫連線的加密)。
- **資料庫的 RLS**：每張資料表都開了 RLS、沒有 policy。網站與 db-migrate 用資料表的擁有者（Supabase 的 `postgres`）連線，不受 RLS 限制；Supabase 的 Data API 用的 anon、authenticated 角色就算拿到專案的 anon key，也一列都讀寫不到。新增資料表時在 `pgTable(...)` 後面加 `.enableRLS()`，不加 policy、不用 FORCE（`migrations.integration.test.ts` 檢查）。Data API 網站用不到，建議關掉（見 [部署 › Supabase 的 Data API 建議關閉](deploy.md#supabase-的-data-api-建議關閉)）。
- **core 的資料表**：`core_users`（帳號、角色、停用、登入失敗次數）、`core_avatar_images`（上傳的頭像）、`core_invites`（邀請，只存雜湊）、`core_rate_limits`（註冊與邀請碼的嘗試次數、用過的驗證碼 nonce 的雜湊、手動同步與續訂的冷卻時間、提醒發過了沒的雜湊）、`core_notifications`（網站通知，依收件人）；各模組的表見〈資料表〉。
- **不把密鑰放進 repo**：
  - `.env*` 都在 `.gitignore` 裡，只有不含值的 `.env.example` 例外。
  - 密鑰只放在 Vercel 的環境變數與 GitHub Secrets，電腦上不保存。
  - 錯誤回應與 log 只記錯誤種類，不帶可能含憑證的原文。畫面上的訂閱狀態也只顯示中文摘要（例如「連線逾時，稍後會自動重試」）。

## 新增模組

1. **建目錄**：建 `src/modules/<id>/`，照上面的結構放檔案，資料表名稱以 `<id>_` 開頭、`pgTable(...)` 後面加 `.enableRLS()`。資料夾名稱就是模組 id：`info.ts` 的 `id`、通知與 log 的 `module`、認領與冷卻的 scope、`allhub:<id>:` 的瀏覽器偏好都用它。
2. **路由**：
   - 頁面放在 `src/app/(main)/<id>/page.tsx`，只 render 模組 `web/pages/` 的元件。
   - API 放在 `src/app/api/<id>/…/route.ts`，只轉接 `web/routes/` 的 handler。
   - `maxDuration` 這類設定要直接寫在 `src/app` 的檔案裡。
   - 外部服務呼叫的端點（webhook）不走登入：加進 `src/proxy.ts` 的 matcher 排除清單（整段比對，後面接 `(?:/|$)`），`src/__tests__/proxy.test.ts` 加一條，端點自己驗簽章。
3. **登記模組**：在 `src/modules/index.ts` 登記 `info`。不會發通知的模組在 `info.ts` 設 `notifies: false`，它就不會出現在「提醒方式」（`src/__tests__/architecture.test.ts` 會檢查這個設定跟有沒有呼叫 `notify()` 一致）。
4. **圖示與顏色**：`info.ts` 的 `icon` 是 `public/` 底下的單色 SVG（用 CSS mask 上色），畫面上用的通用圖示放 `public/icons/ui/`、名稱加進 `core/ui/icon.tsx` 的 `UI_ICON_NAMES`。品牌色從 `ModuleAccent`（`core/module.ts`）挑；要新的顏色時兩邊一起加，`globals.css` 的 `--accent-*` 淺色與深色各一組。模組專用的樣式放在模組的 `web/*.css`（主題頁的 `theme.css`、`page-background.css`，元件的 `<名稱>.css`），在 `src/app/globals.css` 照位置用 `@import` 引入，class 的前綴登記在 `src/__tests__/architecture.test.ts` 的 `MODULE_CSS_PREFIXES`；整頁主題的 class 只放在 `PageTheme` 上（見 `.claude/rules/ui.md` 的畫面風格與樣式檔）。
5. **排程**（有的話）：
   - 在 `src/modules/cron.ts` 登記，用 `expiringTask()` 包起來。
   - `info.ts` 的 `crons` 加一筆中文名稱與在哪幾個 UTC 小時跑（`hours`，每小時的用 `EVERY_HOUR`，只能手動跑的寫空陣列並列進 `src/modules/__tests__/cron.test.ts` 的 `MANUAL_ONLY`）。`/api/cron/hourly` 照它挑排程，系統狀態頁與站長的通知也照它算多久沒跑算太久；`vercel.json` 不用改（固定每個 UTC 小時一條）。同一個模組的排程照 `crons` 的順序一個接一個跑，有先後關係的照順序寫。排程只能寫成每天固定的小時，每週或每月的要先改 `core/cron-schedule.ts` 的算法。
   - 跟其他排程共用那個小時的 300 秒：會等外部服務的排程要有自己的時間上限，用 `core/concurrency.ts` 的 `cronDeadline(自己的上限, context)` 跟這次呼叫的 deadline 取早的，再交給 `eachBefore()` 這類，過了就不開始新的（見上面〈Vercel Cron〉的時間上限）。排程的函式第一個參數不是 `context` 時（例如 `now = new Date()`），在 `cron.ts` 包一層 `(context) => …` 再交給 `expiringTask()`，型別檢查會擋下直接傳的。
   - 不要用 GitHub Actions 的定時排程，它常常略過。
   - `src/modules/__tests__/cron.cache.integration.test.ts` 的 `EXPECTED` 加一列（這個排程讓哪些 tag 失效）。
   - 更新上方的排程表與每個小時跑哪些。
6. **環境變數**（有的話）：加在 `src/core/env.ts`，並依同樣順序加進 `.env.example`；`src/dev/test-env.ts` 加這組的測試值與 `stub…Env()`，並放進跨模組測試用的 `stubAllEnv()`（`env.test.ts` 檢查）；取得方式寫進 [密鑰](secrets.md)。
7. **首頁卡片**（選填）：在 `web/pages/home-card.tsx` 用 `core/ui/home-card.tsx` 的 `HomeCard` 包住卡片內容（標題列先出現，內容有自己的 Suspense 骨架與錯誤邊界），內容先 `requireModule("<模組 id>")` 再讀自己的 `service/cached.ts`；再到 `src/app/(main)/page.tsx` 把它放進 `top`（最上面，寬螢幕 3:2）、`wide`（一張一列，彼此不並排）、`half`（一張時一張一列，兩張時 lg 以上並排；2xl 以上整組跟 `compact` 那組各佔半列）或 `compact`（兩張並排）。卡片外框是 `@container`，內容的欄數用容器查詢（`@md:`、`@4xl:`）依卡片寬度決定。`HomeCard` 的 `variant="plain"` 拿掉卡片外框（影片這類本來就有圖的內容），`variant="bare"` 連標題列都由內容自己畫（天氣），`art` 是標題列的背景圖。
8. **讀寫資料與通知**：
   - 每個人自己的資料表加 `user_id`（NOT NULL，外鍵指向 `core_users`、`on delete cascade`），service 的讀寫一律比對登入者的 id，並寫擁有權（IDOR）測試（規則見 `.claude/rules/multi-user.md`）。
   - 在 `src/__tests__/account-deletion.integration.test.ts` 的 `seedEverything` 補一筆這張表的資料（寫 SQL）：測試從資料庫的外鍵列出每張指向 `core_users` 的表，沒放資料、不是 cascade 或可以是空的都會失敗。
   - 排程會用使用者的憑證或寄通知時，略過停用的人（`.claude/rules/multi-user.md` 的停用＝凍結），在 `src/__tests__/account-disable.integration.test.ts` 或模組自己的整合測試加一條。
   - 頁面讀資料用 `service/cached.ts` 的快取函式，使用者 id 當參數；寫入時讓對應的 tag 失效（規則見 `.claude/rules/cache.md`）。
   - 發通知用 `core/notify.ts` 的 `notify()`，指定收件人的使用者 id。
9. **假外部服務**（有的話）：放在 `dev/mock.mjs`，`npm run mock:external` 會自動載入；它的測試用 `src/dev/mock-request.ts` 的 `mockRequest()` 直接呼叫 `handle`。跟別的模組打同一個外部介面時（例如星穹鐵道與絕區零的 HoYoLAB 角色查詢），只回自己的請求（看 `game_biz` 這類參數），不靠載入順序（`src/dev/__tests__/mock-external.test.ts`）。測試共用的 fixture 也放 `dev/`（只有測試能 import）。
10. **Migration**：執行 `npm run db:generate` 產生 migration，跟程式一起 commit；一個版本最多一個，資料夾留基準檔與這個 major 版累積的；要跟還在跑的舊程式相容（先擴充再收斂，見 [部署 › 之後的部署](deploy.md#之後的部署)）。
11. **文件**：在 [模組設定與使用](modules.md) 加上這個模組的說明；使用聲明（`core/ui/terms-page.tsx`：存了哪些資料、留多久、會連到哪些外部服務）跟著改；模組資料夾裡建這個模組的 `CLAUDE.md` 寫注意事項（每個模組都要有，`architecture.test.ts` 檢查；全站共用的規則寫在 `.claude/rules/`）。

## 移除模組

刪資料表要分兩版（先擴充再收斂：部署時舊程式還在跑，見 [部署 › 之後的部署](deploy.md#之後的部署)）。

1. **這一版：拿掉程式**
   - 入口：`src/modules/index.ts`、`src/modules/cron.ts`、`src/app` 的頁面與 API、首頁的卡片（`src/app/(main)/page.tsx`）、`src/proxy.ts` 的 matcher 與 `src/__tests__/proxy.test.ts`。
   - 刪掉 `src/modules/<id>/`，拿掉 `src/modules/__tests__/cron.cache.integration.test.ts` 的 `EXPECTED` 與 `src/__tests__/account-disable.integration.test.ts` 裡它的那一段。
   - 環境變數：`src/core/env.ts`、`.env.example`、`src/dev/test-env.ts`（含 `stubAllEnv()`），Vercel 上的值也刪掉。
   - 資料表：表的定義已經跟著 `data/schema.ts` 刪了，`npm run db:generate` 產生的 migration 手動去掉 DROP，這一版只是程式不再讀寫。`src/__tests__/account-deletion.integration.test.ts` 的 `seedEverything` 留著這張表的那幾筆（表與外鍵都還在）。
   - 只有它用的圖示、樣式（`web/*.css`、`globals.css` 引入它們的那幾行、`MODULE_CSS_PREFIXES` 與 `SHARED_IN_GLOBALS` 裡它的那幾條）與 `ModuleAccent`、使用聲明、[模組設定與使用](modules.md)、[密鑰](secrets.md)、這頁的排程表與資料表、模組資料夾的 `CLAUDE.md`（跟著資料夾刪）、CHANGELOG。
2. **下一版（舊程式不再上線之後）：刪資料表**
   - migration 手寫 `DROP TABLE`，在 `migrations.integration.test.ts` 明列允許；`seedEverything` 拿掉這張表的那幾筆（不然測試會說沒有這張表）。
   - 留著也沒關係的：瀏覽器裡 `allhub:<id>:` 的偏好、`core_notifications` 裡這個模組的通知（14 天後清掉）、`core_rate_limits` 的認領與冷卻（一天後清掉）。
