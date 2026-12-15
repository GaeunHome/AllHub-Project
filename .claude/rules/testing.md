---
paths:
  - "**/__tests__/**"
  - "src/dev/**"
  - "src/**/dev/**"
  - "vitest.config.mts"
---

# 測試與 E2E

在瀏覽器驗證（E2E）前，就算沒有讀到上面這些檔，也要先讀這份。

## 單元與整合測試

- **不對真實外部服務發請求**：fetch 或 lib 換成替身。`src/dev/vitest-setup.ts` 把全域 `fetch` 換成只能連 localhost 的版本，其他目的地直接丟錯。要回應的測試把 `fakeFetch().impl` 傳給 `fetchImpl`，或 `vi.stubGlobal("fetch", …)`；`vi.mock(path, { spy: true })` 的函式一定要設定回應，不然會呼叫真的實作而被擋下。
- `vitest.config.mts` 開了 `unstubGlobals`：換掉的全域每個測試前自動還原，所以換全域一律寫在測試或 `beforeEach` 裡（寫在最上層或 `beforeAll` 的在第一個測試前就被還原）。環境變數不自動還原（很多測試在 `await import()` 前就設好）。`DEV_EXTERNAL_ORIGIN` 每個測試前清空，要用假伺服器的測試自己設。
- 測試檔一律是 `.test.ts`，放在同資料夾的 `__tests__/` 裡，`__tests__/` 裡也只放測試（`.test.tsx` 不會執行，`architecture.test.ts` 檢查）。

## E2E

- 一律用 `next dev`＋`npm run mock:external`＋`DEV_EXTERNAL_ORIGIN`。**production 模式（`next start`）會忽略 `DEV_EXTERNAL_ORIGIN`**，請求會送到真的服務：`next start` 只測不會對外連線的流程（登入、通知頁、帳號頁、還沒追蹤或連結任何東西的使用者），有追蹤、連結帳號、持股、天氣或跑排程的只能用 `next dev`＋mock。
- 瀏覽器用獨立的 headless Chrome：暫存設定檔，`--host-resolver-rules="MAP * 127.0.0.1:9, EXCLUDE localhost, EXCLUDE 127.0.0.1"` 擋掉外部網域，截圖時順便確認沒有向 localhost 與假伺服器以外發請求。啟動時加 `--disable-features=MacAppCodeSignClone`（不然 macOS 的區域網路設定會多出刪不掉的 Chrome），結束時用 CDP 的 `Browser.close` 正常關閉。
- 瀏覽器一律開 `http://localhost:<port>`，不用 `127.0.0.1`：Next 16 擋其他來源的 `/_next/hmr`（`allowedDevOrigins`），頁面不會 hydrate、按鈕都沒反應。
- 點按一律用 CDP 的 `Input.dispatchMouseEvent`（手機用 `Input.dispatchTouchEvent`），不用 `element.click()`：它不經過命中測試、也不發 pointerdown，會漏掉點不到的問題。
- 分頁用 `Target.createTarget` 開新的再 `Page.bringToFront`，不用啟動時的 about:blank（它算藏起來的分頁，`requestAnimationFrame` 不跑、`<dialog>` 的關閉事件收不到）。
- 手機版截圖要一起開觸控模擬（`Emulation.setTouchEmulationEnabled`），`(hover: none)` 才會成立。
- 改了 CSS 畫面卻沒變：停掉 `next dev`、刪 `.next/dev/cache` 再重開。
- 假外部服務也要回應圖片：各模組的 `dev/mock.mjs` 用 `ctx.image(label, { width, height })` 回佔位圖；YouTube 的縮圖補到真實大小（Chrome 的 LCP 不算太小的圖，量到的 LCP 會不準）。新增外部 API 時 mock 也要加上逼真的回應。
- 觀看頁每次載入前先注入假的 `window.YT.Player`（`Page.addScriptToEvaluateOnNewDocument`），不然會向 youtube.com 載入 iframe_api。假播放器要非同步呼叫 `events.onReady`，按播放時呼叫 `events.onStateChange({ data: 1 })`，提供 `getCurrentTime()`（秒）、`pauseVideo()`（接著呼叫 `onStateChange({ data: 2 })`）與 `destroy()`；看字幕同步時讓時間真的前進、每 250ms 以上才回報一次，影片 id 用 `syncsubs` 開頭（見 `docs/development.md`）。
- 登入與註冊的驗證碼：`next dev` 加 `DEV_CAPTCHA_CODE=K7MRX`（只在非 production 生效）。
- 不建立 `.env.local` 或 `.pglite`：環境變數寫在指令前面，PGlite 用暫存目錄，結束時刪掉並關掉自己啟動的程序。
- 第一個帳號不跑互動式的 `npm run account`：用 `hashPassword()` 算好雜湊直接 insert 進 `core_users`（`role` 給 `owner`），成員走邀請連結註冊。
- 腳本直接查 E2E 的資料庫時，等網站閒下來再查並準備重試：PGlite 只有一條連線，同時送出的查詢會混在一起。

## `src/dev/` 的測試輔助

換掉模組的部分函式用 `vi.mock(path, { spy: true })`，不寫轉接的 `(...a) => fn(...a)`。同一個模組好幾個測試檔要的假資料放模組的 `dev/fixtures.ts`，全站通用的放這裡；`module:` 欄位在模組的 `dev/` 裡要寫成模組 id，所以讀回通知表 module 欄的查詢留在各測試檔。畫面與樣式的測試先找這裡有沒有現成的，不在測試檔各寫一份。

- `test-db-snapshot.ts`：`globalSetup`，整輪只建一次資料庫，快照放在 `node_modules/.cache/allhub-test-db/`。
- `test-db.ts`：`setupTestDb()`（同一個檔案共用一個資料庫，每個測試前清空，所以測試裡不能改表結構）、`openEmptyDb()`、`insertTestUser()`、`insertTestUsers()`（站長 alice＋成員 bob，id 跟 `TEST_SESSION`、`OTHER_SESSION` 一樣）、`logQueries()`／`logStatements()`。
- `test-env.ts`：`stubCoreEnv()` 等，在 `await import()` 前呼叫；跨模組的用 `stubAllEnv()`（新模組的環境變數要加進去，`env.test.ts` 檢查）。
- `test-helpers.ts`：`form`、`captureErrorLog`、`captureWarnLog`、`tagged`／`updated`／`expiredTags`、`markup()`、`textOf()`、`stripTags()`（不用 regex 替換標籤，CodeQL 會報警）、`withoutScripts()`、`escapeRegExp()`，與取欄位的 `inputOf()`、`valueOf()`、`selectOf()`、`buttonsOf()`、`factsOf()` 等。
- `audit-stub.ts`：`@/core/audit` 全部換成它，測紀錄本身的用 `vi.unmock("@/core/audit")`。
- 替身：`session-stub.ts`（預設是站長 `TEST_SESSION`，測擁有權時換成 `OTHER_SESSION`）、`navigation-stub.ts`（`redirect` 丟 `NEXT_REDIRECT:<網址>`）、`toast-stub.ts`、`more-menu-stub.ts`、`fake-fetch.ts`、`fake-storage.ts`。
- `mock-request.ts`：`mockRequest()` 直接呼叫模組 `dev/mock.mjs` 的 `handle`。
- `next-cache-stub.ts`＋`vitest-setup.ts`：`next/cache` 換成 spy；`connection()` 直接放行、`after()` 不做事，要檢查的測試檔自己再 mock。
- `icu-simulation.ts`；`stylesheet.ts`：讀樣式的測試一律用 `readStylesheet()`，不直接讀 `globals.css`，新的樣式測試用 `stylesheetRules()`、`declarationOf()`。
