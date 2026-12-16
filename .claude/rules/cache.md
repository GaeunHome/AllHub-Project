---
paths:
  - "src/**/cached.ts"
  - "src/**/cache-tags.ts"
  - "src/core/cache.ts"
  - "src/**/service/**"
  - "src/**/web/actions*.ts"
  - "src/**/web/routes/**"
  - "src/**/web/pages/**"
  - "src/**/cron.ts"
  - "next.config.ts"
  - "**/*.cache*.test.ts"
---

# 快取

`src/__tests__/cache-rules.test.ts` 檢查。

## 讀取

- 讀取放在各模組的 `service/cached.ts`（core 的在 `notifications/`、`admin/` 的 `cached.ts`；登入檢查不快取），函式開頭依序 `"use cache: remote"`、`cacheLife(...)`、`cacheTag(...)`。一律 remote：Vercel 是 serverless，記憶體快取與 tag 失效跨不了實例。
- 只給頁面與輪詢 API 用；寫入流程、排程、翻譯鎖要讀最新資料，用原本的 service（service、cron、`web/actions*.ts`、`web/routes/` 與 core 的寫入流程都不能 import cached.ts）。例外逐條列在 `ALLOWED_READS`：保留影片的標題快照用觀看頁讀過的 oEmbed（只是顯示用）、交通的輪詢 API（每分鐘都問）、旅遊的匯率 API。
- 依使用者的讀取把使用者 id 當第一個參數（頁面從 `requireSession()` 拿到後傳進去），每個人各自一份；共用的資料（翻譯）只用影片 id。
- 快取函式裡不讀 cookies／headers、不做登入檢查、不寫資料庫（要寫就回傳結果，讓頁面在 `after()` 寫；例外是印出來的錯誤與警告由 `core/logs` 另外寫進 `core_logs`，只在真的讀的那一次寫），所在的檔案也不 import 會讀 cookie 或 header 的檔。參數會以明文成為快取 key，不能放 cookie 或金鑰；回傳值不含金鑰、cookie（連密文）、翻譯鎖、密碼雜湊。

## 外部資料

- 外部 API 的回應**不存資料庫**，只放在快取。效期照資料變動的頻率選 `next.config.ts` 的 profile；讀不到時改用短效期 `external`：成功與失敗各一個 `cacheLife`，寫在讀完之後。
- tag 用 `<模組 id>:external`（沒有寫入點，靠效期更新）；依附資料庫狀態的另外標那張表（例如直播狀態標 `twitch:streamers`）。HoYoLAB 的資料讀了帳號的 cookie，只標帳號的 tag（`starrail:accounts`、`zzz:accounts`），沒有 external tag；絕區零從 HoYoWiki 讀的全身立繪是公開資料、不讀 cookie，標 `zzz:external`（效期 `wiki`，參數只有百科頁與造型）。
- 帳號的 tag 只在帳號那一列真的改了時失效（cookie 失效標記、換新的 cookie、重新加密）：排程用 `trackingAccountChanges()` 記下有沒有改到，立即簽到看 `checkinAccount()` 回傳的 `accountChanged`；開拓力提醒的 `last_stamina_alert_at` 只有排程自己讀，寫了不算改到（站長的決定）；兌換不寫資料庫，不失效。不然每小時的排程會讓頁面重查十幾個 HoYoLAB 端點。絕區零同樣做法，另外的 `zzz:checkin`、`zzz:redeem-codes` 見它的 `CLAUDE.md`。
- 參數一律是明確的識別碼，清單排序後才當參數（`cacheKeyIds()`），不寫成「抓全部帳號」。HoYoLAB 的資料用使用者 id 加帳號 id 讀帳號，cookie 在函式裡自己讀並解密，不進 key 也不進回傳值。

## tag 與失效

- tag 是 `<模組 id>:<資料表>[:<id>]`（core 用 `core:`），定義在各自的 `cache-tags.ts`，呼叫處不手寫字串。讀取標上讀到的每張表，寫入讓改到的表失效。
- tag 不分使用者，只到資料表層級，不要加 `…:<使用者 id>`：使用者很少，多查幾次的成本小；共用的表一次寫入會影響很多人，分使用者的 tag 容易漏。
- 失效由寫入點負責，`*.cache*.test.ts` 是「寫入點 → tag」對照表，新增寫入要加一列：
  - Server Action：`updateTags()`。它已經會讓這次回應帶著重新算繪的頁面，**不要再呼叫 `refresh()`**（`refresh()` 只用在沒有失效任何 tag、但畫面要重繪時）。寫入分好幾步的放 `finally`，單一指令或交易放在成功之後。
  - Route Handler、`after()`：`expireTags()`。`notify()` 自己會讓通知的 tag 失效。
  - 排程：用 `expiringTask(task, ...tags)` 登記，成功或失敗都失效；帳號的 tag 例外，由 service 在真的改了時失效。
  - 觀看頁續翻每批寫回不能重繪，改用 `after(() => expireTags(...))`；還在翻時只讓那支影片的 tag 失效，翻完、失敗或出錯才連整張翻譯表。
- core 裡 import `core/db` 連線或 `core/auth/attempts`、或開頭有 `"use server"` 的檔都算寫入流程（`cached.ts` 除外）。
- 直接改資料庫時快取最多一天後更新，重新部署立即生效。
- vitest 已經把 `next/cache` 換成 spy，測失效直接斷言 `updateTag` 或用 `updated()`、`expiredTags()`、`tagged()`，不要再 `vi.mock("next/cache")`。
