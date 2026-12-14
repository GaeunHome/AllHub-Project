---
paths:
  - "src/core/db/**"
  - "src/**/data/schema.ts"
  - "vercel.json"
  - "CHANGELOG.md"
  - "package.json"
  - "package-lock.json"
  - ".github/**"
  - "drizzle.config.ts"
  - "src/**/cron.ts"
  - "src/modules/*/info.ts"
  - "src/app/api/cron/**"
  - "docs/deploy.md"
---

# 部署、migration 與套件

發版、改資料表或升級套件前，就算沒有讀到上面這些檔，也要先讀這份。

- 套件（使用者要的：全部升到最新、`npm audit` 連開發工具也是 0）：TypeScript 照官方的共存做法，`typescript` 指向 `@typescript/typescript6`（6.0 的 API，給 Next 的建置、typescript-eslint 與 `architecture.test.ts` 解析程式碼，指令是 `tsc6`），`@typescript/native` 是 7.0（`tsc`，型別檢查用），7.x 有 API 後再合成一個；`package.json` 的 `overrides` 把開發工具帶的有漏洞的版本換掉，上游更新後拿掉：drizzle-kit 帶的舊 esbuild；ESLint 與 typescript-eslint 要的 minimatch 10（`minimatch@^10` → `^11.0.10`：11.0.7 以前有 GHSA-cf2h-pxjq-68xw 等，10.x 沒有修正版，lint 實測 11 正常；上游改要 11.0.8 以上時拿掉）；ESLint 要的 cross-spawn 7（`cross-spawn@^7` → `^7.1.2`：7.0.6 以前有 GHSA-ghv9-86vm-4v8m，7.1 起修好、範圍內就能升，override 只是保證不會裝回舊版，ESLint 改要 7.1 以上時拿掉）；ESLint 10 的外掛（react、import、jsx-a11y）還沒宣告支援，安裝時 npm 會警告 peer，lint 實測正常；`@types/node` 跟網站與 GitHub Actions 的 Node 一樣留在 24。資料庫驅動 postgres 4 接 Supabase 的 transaction pooler 要 `max_pipeline: 1`（見 `core/db/index.ts`），Supabase 的 Supavisor 升到 2.10 以後才能拿掉；升級驅動或改連線設定時，本機的 PGlite 測不出連線池的問題，上線後要在正式站連續操作幾分鐘確認。
- PR 合併到 main 時 Vercel 部署與 `db-migrate.yml` 平行執行，舊程式會在新的資料表上跑一小段時間，migration 一律先擴充、之後再收斂：
  - 新欄位可為 null 或有預設值，新表直接加；不刪也不改舊欄位（舊程式明列欄位的 select、insert、upsert 仍要能用；例外是 `youtube_settings.id` 加上 BY DEFAULT 的 identity，舊程式明確給 id 照樣寫得進去；v0.2.8 把 `youtube_settings` 的主鍵從 `id` 換成 `user_id`（使用者要的，分兩版：`id` 欄留著，舊程式的 select、insert 照常，`on conflict ("user_id")` 由主鍵涵蓋））。
  - 既有資料的回填寫在同一個 migration 的 SQL 裡（例如 v0.1.1 把單人版的資料歸給最早建立的站長）。
  - `src/core/db/__tests__/migrations.integration.test.ts`：這一版有回填或舊寫法要顧時，另外寫測試先套到上一版、用舊程式的寫法寫入，再套新的 migration；基準檔之後的每個 migration 自動檢查一開始設 `lock_timeout = 5s`、沒有 drop、rename、alter column（使用者同意的例外逐條列在測試的 `ALLOWED_CONVERGENCE`，多一條少一條都不行，只給還沒併進基準檔的 migration，併進去時一起拿掉），NOT NULL 的新欄位有預設值，新表開了 RLS。
  - migration 只在開新的 major 版時併進基準檔（使用者的決定，v1.3.0 起；之前每一版都併，所以 v1.3.0 以前只能從上一版升級）：資料夾留基準檔 `0000_baseline`（v0.1.6 以前的 0000 到 0013 壓成的，之後每次併進去的也在裡面）與這個 major 版累積、還沒併進去的 migration（v3 從 v3.0.0 起算：v2 累積的 `0001_savings_settle_date`（v2.5.0）在 v3.0.0 併進基準檔，journal 的 `when` 是它的 `1796995553876`，比對的方法與結果在 PR #106；v2.6.0 之後才合併的 `0002_savings_regular_prepay` 沒有併，改名成 `0001_savings_regular_prepay`（`when` 與 SQL 不變，正式資料庫已經套用過，db-migrate 會略過），v3 的 migration 從 `0001` 開始累積，目前是 v3.0.0 的 `0001_savings_regular_prepay`。v2 從 v2.0.0 起算：v1 累積的 `0001_savings_auto_recurring`（v1.4.0）、`0002_drop_dividend_notices`（v1.5.0）、`0003_korean`（v1.6.0）在 v2.0.0 併進基準檔，journal 的 `when` 是 `0003_korean` 的 `1796311742385`，比對的方法與結果在 PR #43；v1 從 v1.3.0 起算，v1.3.0 的 `0001_user_last_seen` 照下面的例外在 v1.3.0 之後的下一版併進基準檔）。開新的 major 版時，確認上一個 major 的 migration 都套用到正式資料庫後，把它們併進基準檔（只併上一個 major 發過版的：最後一版之後才合併、還沒發版的留著當新 major 的 migration，從 `0001` 重新編號、`when` 與 SQL 不變，不然上一個 major 最後一版的資料庫沒套用過它，基準檔的 `when` 改成它的會讓那一版升級時重跑基準檔而失敗）：用 `drizzle-kit generate` 從現在的 schema 重新產生（另外指定輸出資料夾），欄位順序調成跟正式資料庫一樣，再把兩種方式建出來的資料庫逐項比對（表、欄位與順序、預設值、identity、約束、索引、RLS、sequence；刪過欄位的表在正式資料庫的欄位編號有空號，比相對順序，跟著刪掉的 check 也要拿掉），一樣才換掉；journal 的 `when` 等於併進去的最後一個（正式資料庫與上一個 major 的最後一版都套用過它；drizzle 只套時間比最後一筆晚的，這些資料庫會略過基準檔；測試另外模擬這件事）。舊檔留在 git 歷史裡。因此同一個 major 版裡（v3 從 v3.0.0 起；v2 是 v2.0.0 到 v2.6.0；v1 是 v1.3.0 到 v1.7.0）可以直接升到最新，跨 major 要先升到上一個 major 的最後一版（v2 是 v2.6.0：v2.4.1 以前的資料庫最後套用的比基準檔的 `when` 早，直接跳到 v3 時 db-migrate 會重跑基準檔，在第一張已經存在的表失敗、整批退回；v1 是 v1.7.0，v1.5.0 以前的直接跳到 v2 也一樣）。
    - 例外：已經在這個 major 版的起點版本（v3 是 v3.0.0，v2 是 v2.0.0，v1 是 v1.3.0）裡的 migration 隨時可以併，不影響直接跳版：從起點以後開始升級的資料庫都套用過它，基準檔的 `when` 改成它的之後會略過基準檔，新建的資料庫一次建好；起點以前的版本本來就要先升到起點。步驟與逐項比對照上面，不用等開新的 major 版，版本號也不用因此升 major。`0001_user_last_seen` 就是這樣併的（v1.3.0 之後的下一版，比對的方法與結果在 PR #4）。
  - 收斂（刪舊欄位或舊表、把 `user_id` 改成 NOT NULL、刪掉舊索引）要等舊程式不再上線之後的版本，改成 NOT NULL 前先把 null 的列補回或刪掉。drizzle 的查詢會明列 schema 裡的每個欄位，所以刪欄位要分兩版：先從 schema 拿掉（migration 手動去掉 DROP），再下一版才刪。db-migrate 用 GitHub Secrets 的 `MIGRATION_DATABASE_URL`（Session pooler 5432），網站用 `DATABASE_URL`（Transaction pooler 6543）。
    - 例外：v0.1.8 由使用者同意一次做完（`0001_weather_cleanup` 直接刪掉主播表與頻道表的舊 `notify_enabled`、`youtube_settings` 的三個 `*_key_hint`、`savings_accounts.purpose_id` 與 `savings_purposes`、`core_notifications_unread_idx`，`user_id` 先刪掉 null 的列再改成 NOT NULL）。代價：推上 main 後到新版部署完成前（大約一兩分鐘），還在線上的 v0.1.7 讀寫到被刪的欄位會出錯，理財、Twitch、YouTube 的頁面與 webhook 都受影響（Twitch、YouTube 會重送 webhook）；所以推送時避開排程的時段（台北 0 點到 7 點）、不要正在用網站，之後也不能回到 v0.1.7。之後的版本照舊分兩版。
- v0.2.7 從 schema 拿掉的欄位（理財分類的顏色、信用卡的舊截止日、關台紀錄的種類、YouTube 設定表的六個 API Key 與模型欄位、翻譯的舊批次欄位）v0.2.8 的 migration 刪掉了；`youtube_settings` 的主鍵 v0.2.8 換成 `user_id`，舊的 `id` 欄 v0.2.9 刪掉（schema 早就沒有它，drizzle 不會產生，migration 手寫 `DROP COLUMN` 並列進 `ALLOWED_CONVERGENCE`）。v0.2.11 資產走勢改成每天一列（`savings_asset_days`），舊的 `savings_asset_snapshots` 先從 schema 拿掉，v0.2.12 的 migration 手寫 `DROP TABLE` 刪掉，v0.2.13 併進基準檔（基準檔與 snapshot 都沒有這張表了）。
- 除權息提醒拿掉了（站長的決定）：v1.4.0 的 `0001_savings_auto_recurring` 先把 `savings_dividend_notices` 從 schema 拿掉（`db:generate` 產生的 `DROP TABLE` 手動刪掉），v1.5.0 的 `0002_drop_dividend_notices` 手寫 `DROP TABLE`（snapshot 已經沒有這張表，drizzle 不會產生，列在 `ALLOWED_CONVERGENCE`），同時刪掉系統狀態表裡 `savings:dividends` 的排程與服務那兩列。v2.0.0 併進基準檔（基準檔與 snapshot 都沒有這張表與它的 sequence、索引，`ALLOWED_CONVERGENCE` 那一條一起拿掉）。
- 不能回滾、只能往前修：有成員之後不能回到多人化以前的版本（v0.1.0）；v0.1.6 起也不能回到 v0.1.5（舊程式不認得「到期請我確認」，會把薪水、定期定額這類固定收支照原日自動記帳，也看不到持股與帳單）；v0.1.8 起也不能回到 v0.1.7（migration 刪掉了 v0.1.7 的查詢會明列的欄位與表，Instant Rollback 也不要按）；v0.2.2 起也不能回到 v0.2.0（刪掉了 `zh_captions`，回到 v0.2.1 可以）；v1.5.0 起不要回到 v1.3.x（刪掉了 `savings_dividend_notices`，v1.3.x 的除權息排程會失敗，回到 v1.4.0 可以）；v1.6.0 起打開 Supabase 的強制加密之後不要回到 v1.6.0 以前（舊程式連資料庫不加密，會被拒絕連線；要回去先關掉強制加密）。細節在 `docs/deploy.md` 的〈回滾與部署保護〉與〈之後的部署〉。
- 第一次部署的順序（網頁操作）：Supabase 建專案 → Vercel 匯入並填環境變數 → GitHub Secrets 填 `MIGRATION_DATABASE_URL`、`CRON_SECRET`、`HUB_URL` → 重新部署 → 手動跑 db-migrate → `npm run account create`（依提示貼上 Session pooler 連線字串，第一個帳號是站長）→ 登入 → 在「管理」頁用邀請連結邀請其他人。帳號一定在 migration 之後建立。
- 密鑰正本就是 Vercel 的環境變數與 GitHub Secrets（步驟見 `docs/secrets.md`）；Vercel 的環境變數改完要重新部署才生效。換 `ENCRYPTION_KEY`（都在 Vercel 網頁上）：舊值複製到 `ENCRYPTION_KEY_PREVIOUS` → 設新值 → 重新部署 → 等 reencrypt 排程回報 0 筆、沒有失敗 → 刪掉 `ENCRYPTION_KEY_PREVIOUS` 再重新部署。
- 排程（站長要的：每個時間點只呼叫同一支，不會碰到 Vercel 每個專案 100 條的上限）：Hobby 每條一天最多一次、只保證在那個小時內執行，所以 `vercel.json` 固定 24 條，每個 UTC 小時整點一條（`0 H * * *`），都呼叫 `/api/cron/hourly`（`modules/__tests__/cron.test.ts` 檢查條數、路徑與小時）。排程再多都不改 `vercel.json`。
  - 每個排程在哪幾個 UTC 小時跑只寫在模組 `info.ts` 的 `crons`（`hours`，每小時的用 `EVERY_HOUR`；core 自己的在 `core/cron.ts` 的 `CORE_PLANS`），`core/cron.ts` 的 `runDueCrons()` 照現在的 UTC 小時挑出來跑，系統狀態與通知站長也照它算多久沒跑算太久；不另外維護第二份時段。分鐘沒有意義，文件寫台北的「大約幾點」。
  - 同一個模組的排程照 `crons` 的順序一個接一個跑（`savings:recurring` 要在 `savings:trend` 前面），不同模組與 core 的同時跑；一個丟錯不影響其他，每個排程各自記一列結果、失敗各自通知站長。太久沒跑在每次呼叫開始時跟排程同時檢查一次（`alertStaleCrons()`），被 300 秒上限砍掉時也檢查得到。
  - 新增排程：登記到 `src/modules/cron.ts`（用 `expiringTask()`），`info.ts` 的 `crons` 寫中文名稱與 UTC 小時（只能手動跑的寫空陣列並列進 `modules/__tests__/cron.test.ts` 的 `MANUAL_ONLY`；登記了卻沒寫時段的測試會失敗），再更新 `docs/architecture.md` 的排程表與「每個小時跑哪些」。排程一律是每天固定的小時，每週或每月的要先改 `core/cron-schedule.ts` 的算法。
  - 300 秒：route 沒有設 `maxDuration`，靠 Vercel 的 Fluid compute 預設 300 秒（Hobby，關掉時只有 10 秒），同一個小時的排程共用；一次呼叫最久是最慢的模組（同一個模組的加起來）。每次呼叫開始時算一個共用的 deadline（開始後 220 秒：最慢一個 HoYoLAB 帳號約 60 秒加 20 秒給資料庫逾時與寫結果，還在 300 秒內），經 `CronTask` 的 `context` 交給每個排程（手動跑一個也一樣）。會等外部服務的排程要有自己的時間上限，用 `core/concurrency.ts` 的 `cronDeadline(自己的上限, context)` 取早的（星穹鐵道的簽到、開拓力、自動兌換，絕區零的電量、簽到、自動兌換，YouTube 的續訂與清理 Shorts），同一個模組前面的用掉多少後面的就少多少，過了只是不開始新的；新增或換小時前照 `docs/architecture.md` 的〈Vercel Cron〉估算。目前最久的是 UTC 16 點（`starrail:checkin` 加 `starrail:stamina`）與 UTC 4 點（`starrail:stamina` 加 `starrail:redeem`），約 280 秒加寫結果的幾秒。
  - 目前的時段：`starrail:stamina`、`weather:warnings` 每小時；`savings:recurring`→`savings:trend` 與 `starrail:checkin` UTC 16 點（台北 0 點，台北已經是新的一天）；`twitch:cleanup`、`youtube:cleanup`、`starrail:cleanup` 18 點；`starrail:reencrypt`、`youtube:reencrypt`、`travel:cleanup` 19 點；`twitch:sync`、`youtube:renew`、`audit:cleanup` 20 點；`notifications:cleanup` 21 點（跟其他每天一次的錯開，`modules/__tests__/cron.test.ts` 檢查）；`weather:rain` 22 點（台北 6 點，只有這個小時）；`reminders:daily` 23 點與 4 點（台北 7 點與 12 點：中午那一次補寄早上沒寄出去的，不然寄不出去的提醒隔天就被刪掉）；`starrail:redeem` 4 點（每天只有一個時段）；絕區零的 `zzz:battery` 雙數的 UTC 小時（台北雙數點）、`zzz:checkin`→`zzz:reencrypt` 17 點（台北 1 點）、`zzz:redeem` 5 點（台北 13 點）。
  - GitHub Actions 的定時排程常漏跑（實際一天只跑 4–5 次、間隔 3–8 小時），不要用；`.github/workflows/cron.yml` 只給手動執行一個排程（`/api/cron/<排程>`）。
- 分支與 PR（使用者要的，v1.3.0 之後開源協作；給貢獻者看的在 `.github/CONTRIBUTING.md`）：main 受保護，站長自己的改動也開分支走 PR，不直接推。
  - 站長在 repo 裡開的分支用白名單前綴：`feat/` `fix/` `hotfix/` `refactor/` `docs/` `chore/` `release/`，後面接小寫 kebab-case；外部貢獻者在自己的 fork 開分支。PR 標題的 `test`、`perf`、`ci` 類型沒有對應的分支前綴（站長的決定，不加進白名單），這三種改動開 `chore/` 分支。
  - 合併只用 squash，PR 標題就是 main 上的 commit：`<type>(<scope>): <繁體中文簡述>`（`pr-title.yml` 檢查，標題經 `env` 傳進去避免指令注入）。要通過的檢查：`test (1)`、`test (2)`、`test (3)`、`check`、`pr-title`、`version-guard`。站長自己的 PR 用 `gh pr merge --auto --squash`。
  - 合併到 main 就部署正式站並套用 migration，收不回來：外部的 PR 逐行看 `src/core/db/migrations/`、`package.json` 與 `package-lock.json`（新套件、換來源、install script）、`.github/workflows/`（誰拿得到 secret、什麼時候跑）。workflow 不用 `pull_request_target`，PR 的工作拿不到 secret。
  - 一版最多一個 migration：改資料表的 PR 合併之後，下一個改資料表的 PR 合併以前要先發版；兩個 PR 同時產生同一個編號時，後面那個等發版後對齊 main 重新產生。
  - GitHub 與 Vercel 的設定（站長在網頁上設的，改了要跟這裡一起改）：
    - Settings → General：合併只開 squash（標題用 PR 標題），開著自動合併、建議更新分支、合併後自動刪分支；Wiki 關掉（文件都在 `docs/`），Discussions 開著（部署與使用的問題放這裡，Issue 只留問題回報與功能建議，`.github/ISSUE_TEMPLATE/config.yml` 連到它）。
    - Actions：外部貢獻者的 fork PR 一律要站長核准才跑（Require approval for all external contributors），workflow 權限維持唯讀；Actions permissions 勾選 Require actions to be pinned to a full-length commit SHA。workflow 的 `uses:` 一律釘完整的 commit SHA、後面註解版本（例如 `actions/checkout@<sha> # v7.0.1`，`src/__tests__/workflows.test.ts` 檢查）：標籤可以被改指到別的程式碼，SHA 不行。升級 action 時用 `gh api repos/<owner>/<action>/git/ref/tags/<標籤>` 查 SHA，`object.type` 是 `tag`（annotated tag）時再用 `gh api repos/<owner>/<action>/git/tags/<那個 sha>` 查到 commit。db-migrate 安裝套件用 `npm ci --ignore-scripts`（拿得到正式資料庫的連線字串，drizzle-kit 不需要安裝腳本）；`cron.yml` 是 `permissions: {}`，只印 HTTP 狀態碼、不印回應內容（公開 repo 的 log 誰都看得到），不是 2xx 時 job 失敗，排程本身的結果看系統狀態頁。`MIGRATION_DATABASE_URL` 照舊是 repo 層級的 secret（站長的決定：只有站長能推分支，風險可以接受），不另外建 environment。
    - Advanced Security：Private vulnerability reporting（`SECURITY.md` 連到它）、Dependabot alerts、secret scanning 與 push protection 開著；Dependabot 只開警報，套件照舊由站長一起升到最新。
    - Labels：預設的之外多 `資料庫`（會改資料表）與 `待討論`（站長還沒決定要不要做）。
    - Rulesets：`main`（預設分支：禁止刪除與 force push；要 PR、0 個核准、討論要解決、只能 squash；上面六個檢查要過、分支要是最新的；Bypass 不放人，緊急時把這個 ruleset 暫時改成 Disabled，修完改回來）、`branch-names`（所有分支排除 main 與上面的白名單前綴，禁止建立；改白名單時兩邊一起改）、`tags`（`v*` 禁止建立、更新與刪除，Bypass 是 Repository admin，所以站長推標籤時 GitHub 會顯示 Bypassed rule violations）。狀態檢查要先在某個 PR 跑過一次，Ruleset 才選得到。
    - Vercel 的 Settings → Git：Git Fork Protection 開著（fork 的 PR 要站長核准才建預覽，不會拿到環境變數）。
- 發版（站長決定時機，累積幾個 PR 就發）：
  - 版本號只由站長升（使用者要的：一律經過站長的整合才升版）：`package.json`、`package-lock.json` 的版本與 `CHANGELOG.md` 只在站長本人從這個 repo 的 `release/vX.Y.Z` 分支開的 PR 裡改，版本要跟分支名稱一樣；其他 PR（包括站長自己的功能 PR）改到就被 `version-guard.yml` 擋下。標籤 `v*` 由 Ruleset 限定只有站長能建。
  1. 開 `release/vX.Y.Z`：`npm version X.Y.Z --no-git-tag-version`（`package.json` 與 `package-lock.json` 一起改）；`CHANGELOG.md` 從上一個標籤以後合併的 PR 整理（`gh pr list --state merged --base main --search "merged:>=<上一版的日期>"`，PR 模板的「使用者看得到的改變」）；升級時要注意的事寫進 `docs/deploy.md` 的〈之後的部署〉（PR 模板的「自架的人要做的事」）。
  2. PR 標題 `chore(release): vX.Y.Z`，CI 通過後合併。
  3. 在合併後的 commit 打標籤 `vX.Y.Z` 推上去，再 `gh release create vX.Y.Z --title vX.Y.Z --notes-file <這一版的 CHANGELOG 段落>`（自架的人訂閱 Releases 收到通知）。
  - CHANGELOG 新的一版加在最上面（版本與日期），分「新增／改善／修正」，有的才寫；給人看，寫使用者看得到的改變，不寫內部實作；每條後面附 PR 編號，外部貢獻的寫上感謝（例如「（#12，感謝 @帳號）」）。資料庫 migration 寫在那一版的「資料庫」（沒有就寫沒有）。
  - 版本號給自架的人判斷升級要多小心：patch 只有修正，沒有 migration，環境變數與排程都沒變；minor 有新功能或 migration，升級不用手動做事；major 把累積的 migration 併進基準檔（只併起點版本裡的不算，見上面 migration 的例外），或升級要手動做事（新的必填環境變數或密鑰、要先跑什麼、升級後不能回滾）。
