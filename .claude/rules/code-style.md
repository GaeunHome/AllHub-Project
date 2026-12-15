---
paths:
  - "src/**"
---

# 寫法

- 檔名與資料夾 kebab-case，元件與型別 PascalCase，函式與變數 camelCase，常數 UPPER_SNAKE_CASE。
- 註解只寫為什麼：白話、最多兩行、不重述程式碼；不用標點符號，片語之間用空格隔開，只留檔名、識別字、數字與單位本身的符號（例如 `// 伺服器是 UTC 所以本月用台北時間算`）。`eslint-disable` 這類指令照原樣，測試名稱與介面文字不算註解。`src/__tests__/comment-style.test.ts` 檢查行數與全形標點。
- 測試只寫答案來自程式以外的：需求、從輸入手算得出的值、發生過的 bug、架構與快取規則、資料庫與安全（IDOR、交易、migration、權限）。照著程式抄答案的不寫：常數、文案、Tailwind class、內部函式的呼叫次數與順序、先跑程式再貼上的輸出、等於預設值的 props。
- 正式程式不直接呼叫全域 `fetch()`，一律經 `externalFetch()`（開發時改送假伺服器），讀 JSON 用 `readExternalJson()`；例外只有 `core/external-url.ts` 本身與 client 元件呼叫自家的 `/api/`（`architecture.test.ts` 檢查）。
- Server Action 一律寫在開頭有 `"use server"` 的檔案、不寫在函式裡，每個 export 第一個敘述就是 `await requireSession()`、`await requireModule(…)` 或 `await requireOwner()`（不用登入的四個見 security.md，`architecture.test.ts` 檢查）。欄位用 `formText`／`formId`／`formFlag` 讀，寫入包在 `runAction()` 裡（要原樣給使用者看的錯誤丟 `UserError`）；`requireSession()` 與 `redirect()` 放在 `runAction()` 外面。
- 日期時間顯示一律用 `core/time.ts`，不直接用 `Intl.DateTimeFormat`、`Intl.RelativeTimeFormat` 或 `toLocale*String`（ICU 版本不同時空白字元會變，`architecture.test.ts` 檢查）。
- SQL 裡的時間：`lt(table.col, date)` 這類 drizzle 會自己轉；寫在 `sql\`…\`` 裡的一律 `${date.toISOString()}::timestamptz`。postgres-js 不轉 Date 物件，正式環境會丟錯，PGlite 卻會轉，所以測試要檢查送出的參數（例如 YouTube 的 `dateParams`）。
