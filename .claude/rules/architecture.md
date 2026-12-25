---
paths:
  - "src/**"
  - "next.config.ts"
  - "drizzle.config.ts"
  - "vitest.config.mts"
  - "tsconfig.json"
---

# 架構規則

`src/__tests__/architecture.test.ts` 檢查，改規則時兩邊一起改。所有程式碼都在 `src/`，根目錄只放設定檔與文件。

## `src/app/`：路由殼

- 頁面與 layout 只 render 模組 `web/pages/` 或 core 的頁面元件；route handler 只轉接（`export { GET } from …`），排程的 `api/cron/hourly` 與 `api/cron/[task]` 例外，把模組的排程與模組清單交給 core 的 `runDueCrons()`、`runCron()`。segment config（例如 `maxDuration`）必須直接寫在這裡。
- 只能用模組的 `info`、`cron`、`web/pages`、`web/routes`；core 只能用頁面元件（`*-page`、`home-page`、`app-shell`、`session-guard`）、route handler（`auth/captcha-route`、`auth/avatar-route`、`notifications/api`、`push/api`）、`cron`、`robots`、`manifest`、`ui/theme`＋`ui/theme-sync`。這是測試的允許清單，新的入口要加進去（`import type` 不算）。

## `src/core/`：共用基礎

不能 import 模組、模組清單或 `src/app`。不看會用錯的才寫在這裡，其他看檔案本身。

- `env.ts`：所有環境變數（zod，分組用到才驗證，順序同 `.env.example`，`env.test.ts` 檢查）。別處不直接讀 `process.env`，例外只有 `NODE_ENV`、`proxy.ts` 的 `SESSION_SECRET`、`instrumentation.ts` 的 `NEXT_RUNTIME` 與 `NEXT_PHASE`（Next 自己設的，build 時換成字串）、`drizzle.config.ts` 的 `DATABASE_URL`、`src/dev` 的命令列工具（有 `import.meta.main` 的入口）、假外部服務的 `MOCK_` 設定與測試檔；`node:process` 的 `env` 與 `const { env } = process` 也算。新的用法對不上時先回報再決定要不要改規則，不要直接放寬。
- `db/`：postgres-js 接 Supabase pooler，`prepare: false`、`max_pipeline: 1`（Supavisor 2.10 以前收到管線化的查詢不回應，正式站會卡住）、`query_timeout`，`ssl` 由 `db/tls.ts` 決定（見 security.md），這幾項 `client.test.ts` 檢查。`Executor` 是 `db()` 或交易的 `tx`。`db/schema.ts` 放 core 的表與 `ROLE_LABELS`。
  - `db/timing.ts`：查詢耗時的 log，只記耗時、指令與表名，不記條件與參數。
  - `db/users.ts`：`activeOwnerOf(table.userId, 模組 id)` 只留擁有者沒停用、能用這個模組的列；`canUseModuleSql()`；`lockUserRow(executor, userId, mode)` 在交易開頭鎖使用者那一列（`key share` 只擋刪除帳號，`no key update` 連同一個人的其他交易也排隊，先數再新增時用）。
  - `db/reorder.ts`：自己排的順序存檔用 `moveOwnRow()`（先 `lockUserRow`，不是自己的 id 丟模組給的錯誤），新增前用 `nextOwnSlot()`；新順序用 `changedPositions()`＋`integerById()` 組成一句 UPDATE，不要一列一句。畫面的計算在 `order.ts`，伺服器與畫面共用。
- `admin/`：管理頁，只有站長。站長選的營運主控台：頁首是「發布公告」「建立邀請連結」，下面一排四格系統健康，有問題時一條 `NoticeStrip`，再下面是使用者表格（搜尋與篩選在瀏覽器裡做），點一列網址帶 `?user=<id>`，由伺服器算繪那個人的面板（lg 以上 sticky 在旁邊，lg 以下自己佔一頁），最下面是邀請連結與公告兩欄。最後上線、鎖定與權限每次直接讀，不走快取。模組清單與排程清單由 `src/app` 傳進來。
  - 系統狀態頁 `/admin/status`：每次直接讀，外部服務與排程各一張表，正常綠色、異常紅色、太久沒跑黃色、還沒有紀錄灰色（站長的決定），有問題的排前面；最下面是最近 3 天的錯誤與警告數，連到 `/admin/system-logs`。
  - 操作紀錄 `/admin/logs`（見 security.md）、錯誤與警告紀錄 `/admin/system-logs`（見下面的 `logs/`），都每次直接讀。
- `auth/attempts.ts`：`claimOnce()` 同一件事只認領一次（記在 `core_rate_limits`、一天後清掉，週期超過一天的事不能靠它），沒做成時用 `releaseOnce()` 放掉。`auth/password-rules.ts` 瀏覽器也用，不 import 任何東西。
- `claim.ts`：排程寄的提醒同一件事只寄一次，`sendOnce()`、`sendOnceEach()`（一批人各自認領）、`sendOrRelease()`（自己用條件式 update 認領的）；寄不出去放掉認領。
- `cron.ts`：排程入口，`runDueCrons()`（每小時）與 `runCron()`（手動跑一個，名稱用 `Object.hasOwn` 比對）；`cron-schedule.ts` 算多久沒跑算太久；`cron-alerts.ts` 寄排程失敗與太久沒跑給站長。規則見 deploy.md 的排程。
- `concurrency.ts`：`cronDeadline()` 取排程自己的上限與這次呼叫的 deadline 較早的；`eachGroupBefore()`、`eachBefore()` 同時跑幾組、過了 deadline 不開始新的。
- `cooldown.ts`：`takeCooldown()` 每人每段時間一次。
- `crypto.ts`：`encryptSecret()`／`decryptSecret()`，換金鑰的排程用 `reencryptEach()`。
- `notify.ts`：`notify()`、`notifiedSince()`。
- `retention/`：保留期與 `deleteExpired()`。
- `external-url.ts`：`externalFetch()`、`externalAssetUrl()`、`readExternalJson()`（出錯一律記 log 回 null，log 不記網址；要知道原因的給 `onError`，再用 `externalProblem()` 寫成系統狀態上的原因）。
- `json.ts`：讀外部回應的欄位，少了欄位用 `logMissing()` 記一行。
- `api-route.ts`：Route Handler 的骨架，`withSession(guard, work)` 與 `withJsonBody(request, schema, guard, work)`，回應一律 `private, no-store`；新的 JSON route 都用它，回圖片的 route 例外。接住錯誤時先 `unstable_rethrow()`：build 時讀 cookie 會被 Next 中止，那是改成每次請求才執行的訊號，不是失敗。
- `parsed.ts`：lib 解析表單的結果（`ok()`、`fail()`），service 用 `valueOrThrow()` 拆開；不 import 任何東西。
- `text.ts`：名稱與標題存檔前用 `tidyText()`，字數用 `charLength()`（code point）；不 import 任何東西。
- `token-cache.ts`：外部服務的 OAuth token。
- `number.ts`：`groupDigits()` 千分位，不依賴 ICU。
- `ids.ts`：`parseSerialId()`，超過 integer 範圍一律當成找不到（模組不另外寫上限）；不 import 任何東西。
- `module.ts`：`ModuleInfo`（`icon` 必填，`services` 是系統狀態頁的外部服務，`crons` 是排程的中文名稱與 UTC 小時）、`CronTask`、`SearchParams`。
- `time.ts`：台北時間的顯示與 YYYY-MM-DD 的日曆運算。模組不另外寫 `Date.parse(...) / DAY_MS` 或手寫 `+08:00`，沒有時區的日期時間用 `taipeiInstant()`。
- `errors.ts`：`errorKind()`、`logError()`、`connectionProblem()`。
- `form.ts`：Server Action 的欄位解析與 `UserError`。不能加 `"use server"`（每個 export 都會變成可直接 POST 的 action，`architecture.test.ts` 檢查）。不經表單直接呼叫的 Server Action 收到的 id 一律用 `toId()` 驗。`UserError` 的子類別都寫 `name = "類別名稱"`（正式環境壓縮後類別名稱會被改掉），模組的放在 `service/errors.ts`。
- `action.ts`：`runAction()`，要讀 header 與 session，只有 Server Action 能 import。
- `audit/`：操作紀錄（見 security.md）與 `audit:cleanup` 排程。
- `logs/`：各模組的錯誤與警告另外存進 `core_logs`（Vercel 免費方案的 log 留不久）。
  - `src/instrumentation.ts` 的 `register()` 只在 Node 的伺服器、不是 build 時呼叫 `installLogCapture()`，把 `console.error`、`console.warn` 包一層：照原樣印，`[模組]` 開頭的才另外寫。
  - `logEntryOf()`：Error 只寫種類、物件不寫、最長 500 字；`[logs]` 自己的與開發時 Next 轉印瀏覽器的 `[browser]` 不寫。
  - 同一小時同一則合併算次數，每個實例每分鐘最多寫 100 次。請求裡用 `after()` 寫，拿不到請求時直接送出去。
  - 站長在 `/admin/system-logs` 看，`logs:cleanup` 刪最後一次超過 3 天的。
- `status.ts`：系統狀態，只更新不新增。`recordCronRun()` 由 `runCron()` 統一呼叫；模組的 service 用 `reportService()`、`trackService()` 回報，服務 id 是「模組 id:種類」，要在 `info.ts` 宣告 `services`（`architecture.test.ts` 檢查一一對應）。同一個平台依功能分開記（例如 `starrail:note`、`starrail:warps`），不然一個成功會蓋掉另一個的錯誤；使用者自己的 cookie 失效不回報；快取函式裡不能寫，所以只有打開頁面才讀的資料記不到。
- `announcements/`、`push/`、`notifications/`：見各自的 `CLAUDE.md`。`cache.ts` 見 cache.md。`same-origin.ts`、`manifest.ts`、`robots.ts`。
- `ui/`：共用的畫面元件，清單在 ui.md 的〈core/ui 的共用元件〉。

## `src/modules/<id>/`：功能模組

- 彼此獨立：不能 import 其他模組、模組清單或 `src/app`。
- 根目錄只有 `info.ts`、`cron.ts` 與這個模組的注意事項 `CLAUDE.md`（每個模組都要有），前兩個登記在 `src/modules/index.ts`、`src/modules/cron.ts`；各層不 import 根目錄（環境變數用 `@/core/env`，service 裡另外寫死模組 id）。
- 沒有呼叫 `notify()` 的模組在 `info.ts` 設 `notifies: false`。只有首頁卡片的模組設 `homeOnly: true`、`href` 填 `/`（導覽列與首頁的模組入口不列出它）。
- 模組 id 就是資料夾名稱：`info.id`、`module:`、`logError` 的 scope、認領與冷卻的 scope（寫成「模組 id:種類」）與 `allhub:<id>:` 的 localStorage key 都要一樣。
- 四層只能往下依賴：`web → service → data → lib`。web 只能 `import type` data，不能用 `@/core/db`，登入檢查一律用 `requireModule("<模組 id>")`，也不直接用會寫資料庫的 `core/notify`、`core/cooldown`、`core/auth/attempts`、`core/claim`、`core/retention/cleanup`（經 service）。service、data、lib 不 import `@/core/auth`（`import type` 除外）與 `next/headers`，使用者 id 由 web 傳進來。
- 資料夾：`web/`（`pages/`、`components/`、`actions.ts`、`routes/`、`*.css`）、`service/`、`data/schema.ts`、`lib/`、`dev/`（`dev/mock.mjs` 是假外部服務，`mock:external` 自動載入；測試共用的 TS 輔助）。只有測試檔可以 import 同模組的 `dev/`；`dev/` 的 TS 輔助只 import 同模組的 lib、data 與 `src/dev`。

## 首頁

- 卡片放在模組的 `web/pages/home-card.tsx`，要提醒的事放在 `web/pages/home-notices.tsx`（回傳 `NoticeItem`），都由 `src/app/(main)/page.tsx` 組合，交給 core 的 `HomePage` 排版（`architecture.test.ts` 檢查每張卡片都組合到首頁）。
- 每一區是 `{ id, card }` 的陣列，core 先依登入者能用的模組過濾再排版：`notices` 是最上面的「今天要注意」；`top` 是天氣與提醒與倒數，lg 以上 3:2；`wide` 一張一列；`half` 是星穹鐵道與絕區零（站長的決定，兩個遊戲放一起），兩張時 lg 以上左右並排；`compact` 兩張一列，最後固定是未讀通知，core 自己算單雙數補滿。排欄寫在 `HomePage` 的外框上，core 不 import 模組。
- 卡片外框用 `HomeCard`（內容各自包 Suspense 與 `CardErrorBoundary`，慢或出錯只影響那一張）；內容先 `requireModule()` 再讀模組自己的 `service/cached.ts`（使用者 id 當第一個參數，跟模組頁共用快取），不另外寫一套讀法。

## 資料表

- 只能定義在 `core/db/schema.ts`（`core_` 開頭）或模組的 `data/schema.ts`（`<id>_` 開頭）。
- 每張表都在 `pgTable(...)` 後面加 `.enableRLS()`，不加 policy、不用 FORCE：Supabase 的 Data API 用 anon、authenticated 讀寫 `public` 的表，開了 RLS 又沒有 policy 就一列都碰不到；網站與 db-migrate 用擁有者 `postgres` 連線，不受影響（`migrations.integration.test.ts` 檢查）。

## `src/dev/`

- 命令列工具、假外部服務入口、測試輔助，正式程式不能 import。測試輔助見 testing.md。
- 命令列工具與 `core/auth/credentials.ts`（含 `password-rules.ts`）、`core/db/schema.ts`、`core/db/tls.ts`（含 `supabase-ca.ts`）、`core/errors.ts` 會被純 node 載入：相對路徑寫 `.ts`、不能用 `@/`、型別用 `import type`（`account.test.ts` 實際載入一次確認）。
