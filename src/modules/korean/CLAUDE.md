# 韓文學習（korean）的注意事項

全站的規則在根目錄的 `CLAUDE.md` 與 `.claude/rules/`（讀寫相關的檔案時自動載入），這裡只寫這個部分自己的。還沒做的階段（字母表、發音規則、文法課、跟讀）的規劃在 `docs/plans/korean.md`。

- 第一階段只有單字複習：學習首頁 `/korean`（`web/pages/korean-page.tsx`）、複習頁 `/korean/review`（`review-page.tsx`，`?mode=new` 只學新單字、`?mode=extra` 今天的量做完後再學 5 個）、首頁卡片（`home-card.tsx`，放在 `compact`）。不發通知（`notifies: false`），沒有排程、沒有外部服務。
- 資料表（第一個 PR 的 `0003_korean` 一次建好，之後的階段不改表）：`korean_cards`（每人每張學過的卡一列，主鍵 `(user_id, card_id)`）、`korean_progress`（課與跟讀的進度，第二階段起才寫）、`korean_settings`（每人一列：每日新單字、連續天數，第一次存檔或改設定時才建）、`korean_days`（每人每天一列，留 400 天）。都是依使用者的表，見 `.claude/rules/multi-user.md`。
- **卡片 id 不能改、不能重用**：`w:<韓國語基礎辭典的詞條編號>`。`lib/content/ids.lock` 記下發過的每個 id（只增不減），拿掉的詞在 `vocab/index.json` 的 `retired`，伺服器不再收它的作答、畫面不顯示，資料庫的列留著。詞庫改了意思或例句時 id 不變、進度保留。`lib/__tests__/content.test.ts` 檢查。
- **詞庫只能用命令列工具產生**（`src/dev/korean-content.ts`，用法見 `docs/development.md`）：`extract` 讀 repo 外面的原始檔（路徑當參數，原始檔不進 repo，只讀不執行），對國立國語院的學習用詞彙目錄與韓國語基礎辭典（同形詞對不出來的寫在 `MANUAL_MATCH`）；中文由 AI 轉繁體與台灣用語、另一個 AI 盲審後交給 `build`；`check` 檢查格式、id、簡體字（`src/dev/korean-simplified.ts`）與「·」。不要手改 `lib/content/` 的 JSON。
- **`lib/content/LICENSE.md` 不能刪**：詞庫是 CC BY-SA 2.0 KR 的衍生資料，不在 MIT 範圍內；改了來源或處理方式要一起改它與 README 的〈第三方聲明〉。
- 詞庫是靜態檔：`vocab/a-*.json` 每檔約 200 詞，瀏覽器用 `vocab/loaders.ts` 的 `import()` 只載入這一輪要用的檔（每檔一個 chunk，`/_next/static` 不用登入就讀得到，內容都是開放授權的資料）；`vocab/index.json` 只在伺服器讀（`lib/vocab-index.ts`：驗證卡片 id、照順序挑新單字），client 元件不能 import 它。
- 間隔複習是 `lib/srs.ts` 的 SM-2（學習中 1 分鐘、10 分鐘，畢業 1 天、簡單 4 天，熟練度 2.5 起、最低 1.3，忘記時重新學習 10 分鐘、回來是 1 天），瀏覽器算按鈕下面的時間，伺服器照作答時間重算，兩邊同一份；測試照手算的天數寫。
- 作答先存在瀏覽器（`web/pending-answers.ts`，key `allhub:korean:pending:<使用者 id>`，換人登入不會送到別人的帳號），一輪結束、按結束、累積 50 題、頁面藏起來（`keepalive`）時整批 POST `/api/korean/sync`（`web/routes/sync.ts`，`withJsonBody`，body 是 strict 的 zod，不收 user id，最多 500 題）。不用 Server Action：藏起來時要 keepalive、送完不重繪，作答太多也不寫操作紀錄；每日新單字的設定照舊用 Server Action。
  - 伺服器（`service/sync.ts`）：`lockUserRow(…, "no key update")` 讓同一個人的同步排隊，照作答時間排序、從資料庫現在的列重算；作答時間不晚於 `last_reviewed_at` 的跳過（重送與兩台裝置交錯不會算兩次），不認得的卡與時間超出往前 14 天、往後 5 分鐘的那一題丟掉；同一個交易累加 `korean_days`、更新連續天數、刪掉自己 400 天前的 `korean_days`。成功寫入才 `expireTags()`。
  - 送不出去就留在瀏覽器，學習首頁的「今日複習」寫「N 題待存檔」，打開時再送一次。
- 連續天數：那一天（台北日期）至少複習一張就算，存在 `korean_settings`；顯示時在快取外面用今天判斷（最後一次是今天或昨天才算還在，`lib/rules.ts` 的 `liveStreak()`）。另一台裝置晚送的較早日子不改連續天數。
- 快取（`service/cached.ts`）：`cachedSummary`（到期張數照台北日期分組、最近 14 天、學過幾張、設定）首頁卡片與學習首頁共用，「今天」在快取外面用目前的台北日期挑（`web/korean-view.ts`）；`cachedDueCards(userId, 今天)`、`cachedLearnedIds` 給複習頁。
- 畫面：站長選的「韓紙書房」整頁主題 `.theme-korean`（`web/theme.css`、`web/page-background.css`，只換 CSS 變數，導覽列維持全站的樣子）：淺色米白紙配墨色字、深色暖墨色，主色丹青青綠、點綴朱紅，韓文大字用明朝體（系統字型，不載入外部字型），字卡底下是原稿紙格線、右上角朱紅的印章寫詞性的第一個字。元件樣式在 `web/korean.css`，class 前綴 `kr-`。模組的品牌色是 `teal`。首頁不換主題，卡片標題列的圖是 `public/images/scenes/banner-korean.svg`（白字，照全站卡片的做法畫成暮色）。
  - 朗讀用瀏覽器的 `speechSynthesis`（`web/speech.ts`），優先挑裝置上的韓文語音；沒有時按下去跳「這台裝置沒有韓文語音」。
  - 字卡：空白鍵翻面、1–4 評分（`listenPageKeys()`，有彈出層時不處理）；「再一次」與學習中的卡排到這一輪的最後。例句來源寫在 i 圓圈。
  - 課程地圖第一階段只列四段、都寫「之後開放」；「單字庫」卡片最下面連到 GitHub 上的 `LICENSE.md`。
