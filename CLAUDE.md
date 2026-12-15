@AGENTS.md

# CLAUDE.md

AllHub Project：個人整合系統。

- 使用者：站長管理，其他人只能用站長的邀請連結註冊；各模組的資料依使用者分開，只有 YouTube 的翻譯與旅遊的旅程共用。
- 技術：Next.js 16 App Router＋TypeScript＋Drizzle＋PostgreSQL＋Tailwind 4，部署到 Vercel Hobby＋Supabase。
- 文件：`docs/` 的 `deploy.md`、`secrets.md`、`modules.md`、`architecture.md`、`development.md`；送 PR 的流程在 `.github/CONTRIBUTING.md`。

## 規則在哪裡

這份只放每次都要知道的事，詳細規則用到時才載入（站長的決定：不多用 token）。不要在這份用 `@` 引用規則檔（會跟著一起載入）；新的規則寫進對應主題的檔，這份只加一行摘要。

- `.claude/rules/` 的規則檔用 `paths` 指定相關的檔案，讀寫到時自動載入；沒碰到也要用到時先自己讀（瀏覽器驗證前讀 `testing.md`，發版、改資料表、升級套件前讀 `deploy.md`）。
  - `architecture.md` 分層、core 各檔、模組結構、首頁卡片、資料表；`code-style.md` 命名、註解、測試寫什麼、Server Action、時間。
  - `ui.md` 畫面與樣式；`security.md` 登入、權限、標頭、驗證碼、次數限制、憑證；`multi-user.md` 擁有權、共用的例外、停用＝凍結。
  - `cache.md` 快取；`testing.md` 測試與 E2E；`data-retention.md` 資料留多久；`deploy.md` 套件、migration、排程、PR 與發版。
- 各模組與 core 幾個功能的注意事項在各自資料夾的 `CLAUDE.md`（每個模組都要有，`architecture.test.ts` 檢查），全站共用的規則只寫在 `.claude/rules/`。

## 指令

- 檢查：`npm test`（vitest＋記憶體 PGlite；CI 加 `--pool=forks`，本機用 threads）、`npm run lint`、`npm run build`、`npm run typecheck`（要用 build 產生的型別，放最後）。
- 改 `core/db/schema.ts` 或模組的 `data/schema.ts` 後 `npm run db:generate`，migration 一起 commit；不要從本機對正式資料庫 migrate。
- 本機：`npm run db:local`（PGlite，要設 `DATABASE_POOL_MAX=1`）、`npm run mock:external`（搭配 `DEV_EXTERNAL_ORIGIN=http://127.0.0.1:4010`）。
- 帳號：`npm run account create`（第一個是站長）／`passwd <帳號>`（也解除鎖定）／`unlock <帳號>`／`list`（`src/dev/account.ts`）。

## 每次都要守的規則

細節在規則檔，兩邊不一致時以規則檔為準並修正這裡。

- 回覆、介面文字、註解與測試名稱用繁體中文。
- 架構：程式都在 `src/`，模組 `web → service → data → lib` 只能往下依賴、彼此獨立，core 不 import 模組（`architecture.test.ts`）。
- 不裝新套件、不改資料表結構，除非使用者要求；套件全部用最新版、`npm audit` 要是 0；改資料表先擴充、之後再收斂，一版最多一個 migration（deploy.md）。
- 註解只寫為什麼，白話、最多兩行、不用全形標點（`comment-style.test.ts`）。
- 測試只寫答案來自程式以外的；改行為先寫會失敗的測試；不為了通過而刪除或放寬既有測試。
- 使用者 id 一律來自 `requireSession()`／`requireModule()`，收 id 的讀寫同時比對 `user_id`，別人的資料當作不存在。
- 對外請求一律經 `externalFetch()`；日期時間顯示一律用 `core/time.ts`；SQL 裡的時間傳 ISO 字串。
- 測試與 E2E 不對真實外部服務發請求；E2E 用 `next dev`＋假伺服器，驗證完關掉瀏覽器與伺服器、刪掉暫存檔。
- 設計風格先問：改配色、版面方向、新頁面長什麼樣子之前，先給使用者看方向與選項。
- 畫面：不用灰色的說明字、不用「·」串好幾件事、讀不到外部資料寫「暫時無法讀取」、小標籤越少越好。
- 密鑰只在 Vercel 的環境變數與 GitHub Secrets，原始碼與本機都不放。
- main 受保護：改動都開分支、走 PR、squash 合併（`.github/CONTRIBUTING.md`）；版本號與 `CHANGELOG.md` 只在站長發版的 `release/vX.Y.Z` PR 裡改，一般的 PR 不升版。
- 提交、打標籤、推送、開 PR 與合併都要使用者說了才做。
- README 保持精簡，細節寫在 docs/；新增功能時更新對應的 docs 頁。
- 還沒做的功能規劃放 `docs/plans/`：一個功能一個檔，開頭寫狀態，列出做法與待決定；做完時搬進對應的文件、刪掉規劃。
