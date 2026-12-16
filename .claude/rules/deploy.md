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

## 套件

- 全部升到最新，`npm audit` 連開發工具也是 0（站長的決定）。
- TypeScript 6 與 7 共存：`typescript` 指向 `@typescript/typescript6`（Next 的建置、typescript-eslint 與 `architecture.test.ts` 用，指令 `tsc6`），`@typescript/native` 是 7（`tsc`，型別檢查），7.x 有 API 後再合成一個。
- `package.json` 的 `overrides` 把開發工具帶的有漏洞的版本換掉，上游改要修正版後拿掉：drizzle-kit 帶的舊 esbuild、ESLint 與 typescript-eslint 的 `minimatch@^10` → `^11.0.10`（10.x 沒有修正版）、ESLint 的 `cross-spawn@^7` → `^7.1.2`。
- ESLint 10 的外掛（react、import、jsx-a11y）安裝時會警告 peer，lint 實測正常。`@types/node` 跟網站與 GitHub Actions 的 Node 一樣留在 24。
- postgres 驅動的 `max_pipeline: 1` 要等 Supabase 的 Supavisor 升到 2.10 才能拿掉。升級驅動或改連線設定時，本機的 PGlite 測不出連線池的問題，上線後要在正式站連續操作幾分鐘確認。

## migration

- PR 合併到 main 時 Vercel 部署與 `db-migrate.yml` 平行執行，舊程式會在新的資料表上跑一小段時間，所以一律先擴充、之後再收斂：
  - 新欄位可為 null 或有預設值，新表直接加；不刪也不改舊欄位，舊程式明列欄位的 select、insert、upsert 要能用。
  - 既有資料的回填寫在同一個 migration 的 SQL 裡。
  - 收斂（刪舊欄位或舊表、改成 NOT NULL、刪舊索引）要等舊程式不再上線之後的版本，改成 NOT NULL 前先把 null 的列補回或刪掉。drizzle 會明列 schema 的每個欄位，所以刪欄位分兩版：先從 schema 拿掉（migration 手動去掉 DROP），下一版再手寫 `DROP` 並列進 `ALLOWED_CONVERGENCE`（schema 已經沒有它，drizzle 不會產生）。
- `src/core/db/__tests__/migrations.integration.test.ts`：基準檔之後的每個 migration 自動檢查一開始設 `lock_timeout = 5s`、沒有 drop、rename、alter column（站長同意的例外逐條列在 `ALLOWED_CONVERGENCE`，併進基準檔時一起拿掉）、NOT NULL 的新欄位有預設值、新表開了 RLS。有回填或舊寫法要顧時，另外寫測試先套到上一版、用舊程式的寫法寫入，再套新的 migration。
- 一版最多一個 migration：改資料表的 PR 合併後，下一個改資料表的 PR 合併以前要先發版；兩個 PR 產生同一個編號時，後面那個等發版後對齊 main 重新產生。合併以前可以刪掉重新產生，合併後已經套用到正式資料庫，不能再改。
- db-migrate 用 GitHub Secrets 的 `MIGRATION_DATABASE_URL`（Session pooler 5432），網站用 `DATABASE_URL`（Transaction pooler 6543）。

### 基準檔

- 資料夾只有基準檔 `0000_baseline` 與這個 major 版累積、還沒併進去的 migration（從 `0001` 開始）。migration 只在開新的 major 版時併進基準檔（站長的決定）。
- 同一個 major 版裡可以直接升到最新，跨 major 要先升到上一個 major 的最後一版（不然 db-migrate 會重跑基準檔，在第一張已經存在的表失敗）。
- 開新的 major 版時：確認上一個 major 的 migration 都套用到正式資料庫，只併上一個 major 發過版的；最後一版之後才合併、還沒發版的留著，改名從 `0001` 重新編號，`when` 與 SQL 不變。
  - 用 `drizzle-kit generate` 從現在的 schema 重新產生到另一個資料夾，欄位順序調成跟正式資料庫一樣，再把兩種方式建出來的資料庫逐項比對（表、欄位與順序、預設值、identity、約束、索引、RLS、sequence；刪過欄位的表比相對順序），一樣才換掉。做法的範例見 PR #106。
  - journal 的 `when` 等於併進去的最後一個：已經套用過它的資料庫會略過基準檔（測試另外模擬這件事）。舊檔留在 git 歷史裡。
- 例外：已經在這個 major 的起點版本裡的 migration 隨時可以併（從起點以後升級的資料庫都套用過它），步驟同上，不用升 major。

## 不能回滾

- 只能往前修。不能回去的版本（v0.1.0、v0.1.5、v0.1.7、v0.2.0、v1.3.x，以及打開 Supabase 強制加密後的 v1.6.0 以前）與原因在 `docs/deploy.md` 的〈回滾與部署保護〉。

## 第一次部署與密鑰

- 第一次部署的步驟在 `docs/deploy.md`；帳號一定在 migration 之後建立。
- 密鑰的步驟在 `docs/secrets.md`；Vercel 的環境變數改完要重新部署才生效。
- 換 `ENCRYPTION_KEY`：舊值複製到 `ENCRYPTION_KEY_PREVIOUS` → 設新值 → 重新部署 → 等 reencrypt 排程回報 0 筆、沒有失敗 → 刪掉 `ENCRYPTION_KEY_PREVIOUS` 再重新部署。

## 排程

- `vercel.json` 固定 24 條，每個 UTC 小時整點一條，都呼叫 `/api/cron/hourly`（Hobby 每條一天最多一次；`modules/__tests__/cron.test.ts` 檢查）。排程再多都不改 `vercel.json`（站長的決定）。
- 每個排程在哪幾個 UTC 小時跑只寫在模組 `info.ts` 的 `crons`（`hours`，每小時的用 `EVERY_HOUR`；core 的在 `core/cron.ts` 的 `CORE_PLANS`），不另外維護第二份。一律是每天固定的小時，每週或每月的要先改 `core/cron-schedule.ts`。
- 同一個模組的排程照 `crons` 的順序一個接一個跑（`savings:recurring` 要在 `savings:trend` 前面），不同模組同時跑；一個丟錯不影響其他，各自記結果、失敗各自通知站長。
- 新增排程：登記到 `src/modules/cron.ts`（用 `expiringTask()`），`info.ts` 的 `crons` 寫中文名稱與 UTC 小時（只能手動跑的寫空陣列並列進 `cron.test.ts` 的 `MANUAL_ONLY`），再更新 `docs/architecture.md` 的排程表。
- 時間上限：靠 Vercel Fluid compute 預設的 300 秒（同一個小時的排程共用，最久是最慢的模組加起來）。每次呼叫開始時算一個共用的 deadline（開始後 220 秒），經 `CronTask` 的 `context` 交給每個排程。會等外部服務的排程要用 `cronDeadline(自己的上限, context)` 取早的，過了只是不開始新的。新增或換小時前照 `docs/architecture.md` 的〈Vercel Cron〉估算；目前最久的是 UTC 16 點與 4 點（星穹鐵道），約 280 秒。
- `notifications:cleanup` 跟其他每天一次的錯開小時（`cron.test.ts` 檢查）。
- 不用 GitHub Actions 的定時排程（常漏跑）；`.github/workflows/cron.yml` 只給手動執行一個排程。

## 分支與 PR

- main 受保護，站長自己的改動也開分支走 PR（給貢獻者看的在 `.github/CONTRIBUTING.md`）。
- 站長在 repo 裡開的分支用白名單前綴 `feat/` `fix/` `hotfix/` `refactor/` `docs/` `chore/` `release/`，後面接小寫 kebab-case；`test`、`perf`、`ci` 類型的改動開 `chore/` 分支（站長的決定，不加進白名單）。
- 合併只用 squash，PR 標題就是 main 上的 commit：`<type>(<scope>): <繁體中文簡述>`（`pr-title.yml` 檢查）。要通過 `test (1)`、`test (2)`、`test (3)`、`check`、`pr-title`、`version-guard`。站長自己的 PR 用 `gh pr merge --auto --squash`。
- 合併到 main 就部署正式站並套用 migration，收不回來：外部的 PR 逐行看 `src/core/db/migrations/`、`package.json` 與 `package-lock.json`（新套件、換來源、install script）、`.github/workflows/`。workflow 不用 `pull_request_target`，PR 的工作拿不到 secret。

### GitHub 與 Vercel 的設定

站長在網頁上設的，改了要跟這裡一起改。

- General：只開 squash（標題用 PR 標題）、自動合併、建議更新分支、合併後刪分支；Wiki 關掉，Discussions 開著（`ISSUE_TEMPLATE/config.yml` 連到它）。
- Actions：外部貢獻者的 fork PR 每次都要站長核准才跑（`all_external_contributors`），workflow 權限唯讀，要求 action 釘完整的 commit SHA。`uses:` 一律寫完整的 SHA、後面註解版本（`src/__tests__/workflows.test.ts` 檢查）；查 SHA 用 `gh api repos/<owner>/<action>/git/ref/tags/<標籤>`，`object.type` 是 `tag` 時再查 `git/tags/<sha>` 拿 commit。
- db-migrate 安裝套件用 `npm ci --ignore-scripts`；`cron.yml` 是 `permissions: {}`，只印 HTTP 狀態碼、不印回應內容（公開 repo 的 log 誰都看得到）。`MIGRATION_DATABASE_URL` 是 repo 層級的 secret（站長的決定），不另外建 environment。
- Advanced Security：Private vulnerability reporting、Dependabot alerts、secret scanning 與 push protection 開著；Dependabot 只開警報。
- Code scanning：CodeQL 用預設設定（JavaScript／TypeScript 與 Actions），PR 帶進新的警報時 CodeQL 檢查會失敗。它不在 ruleset 的必要檢查裡，照樣要修好再合併；測試裡的正規表示式也算（網址先 `escapeRegExp()`）。
- Labels：多 `資料庫` 與 `待討論`。
- Rulesets：`main`（禁止刪除與 force push；要 PR、0 個核准、討論要解決、只能 squash；上面六個檢查要過、分支要是最新的；Bypass 不放人，緊急時暫時改成 Disabled）、`branch-names`（白名單前綴以外禁止建立，改白名單時兩邊一起改）、`tags`（`v*` 只有 Repository admin 能建）。
- Vercel 的 Git Fork Protection 開著。

## 發版

站長決定時機，累積幾個 PR 就發。

- 版本號只由站長升（站長的決定）：`package.json`、`package-lock.json` 的版本與 `CHANGELOG.md` 只在站長從這個 repo 的 `release/vX.Y.Z` 分支開的 PR 裡改，版本要跟分支名稱一樣；其他 PR 改到就被 `version-guard.yml` 擋下。
1. 開 `release/vX.Y.Z`：`npm version X.Y.Z --no-git-tag-version`；`CHANGELOG.md` 從上一個標籤以後合併的 PR 整理（`gh pr list --state merged --base main --search "merged:>=<上一版的日期>"`，PR 模板的「使用者看得到的改變」）；升級時要注意的事寫進 `docs/deploy.md` 的〈之後的部署〉。
2. PR 標題 `chore(release): vX.Y.Z`，CI 通過後合併。
3. 在合併後的 commit 打標籤 `vX.Y.Z` 推上去，再 `gh release create vX.Y.Z --title vX.Y.Z --notes-file <這一版的 CHANGELOG 段落>`。
- CHANGELOG 新的一版加在最上面（版本與日期），分「新增／改善／修正」，有的才寫；寫使用者看得到的改變，不寫內部實作；每條附 PR 編號，外部貢獻的寫上感謝（「（#12，感謝 @帳號）」）；資料庫 migration 寫在那一版的「資料庫」（沒有就寫沒有）。
- 版本號：patch 只有修正，沒有 migration，環境變數與排程都沒變；minor 有新功能或 migration，升級不用手動做事；major 把累積的 migration 併進基準檔（起點版本裡的例外不算），或升級要手動做事（新的必填環境變數或密鑰、要先跑什麼、升級後不能回滾）。
