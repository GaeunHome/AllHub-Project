# 韓文學習（korean）的注意事項

全站的規則在根目錄的 `CLAUDE.md` 與 `.claude/rules/`（讀寫相關的檔案時自動載入），這裡只寫這個部分自己的。還沒做的階段（跟讀）的規劃在 `docs/plans/korean.md`。

- 頁面：學習首頁 `/korean`（`web/pages/korean-page.tsx`）、複習頁 `/korean/review`（`review-page.tsx`，`?mode=new` 只學新單字、`?mode=extra` 今天的量做完後再學 5 個）、字母表 `/korean/hangul`（`hangul-page.tsx`，第二階段）、課 `/korean/lessons/<課 id>`（`lesson-page.tsx`，第二階段起，文法課也是同一頁）、首頁卡片（`home-card.tsx`，放在 `compact`）。不發通知（`notifies: false`），沒有排程、沒有外部服務。
- 資料表（第一個 PR 的 `0003_korean` 一次建好，v2.0.0 併進基準檔，之後的階段不改表）：`korean_cards`（每人每張學過的卡一列，主鍵 `(user_id, card_id)`）、`korean_progress`（課的進度，item id 是 `lesson:<課 id>`，之後跟讀也寫在這裡）、`korean_settings`（每人一列：每日新單字、連續天數，第一次存檔或改設定時才建）、`korean_days`（每人每天一列，留 400 天）。都是依使用者的表，見 `.claude/rules/multi-user.md`。
- **卡片 id 不能改、不能重用**：`w:<韓國語基礎辭典的詞條編號>`。`lib/content/ids.lock` 記下發過的每個 id（只增不減），拿掉的詞在 `vocab/index.json` 的 `retired`，伺服器不再收它的作答、畫面不顯示，資料庫的列留著。詞庫改了意思或例句時 id 不變、進度保留。`lib/__tests__/content.test.ts` 檢查。
- **詞庫只能用命令列工具產生**（`src/dev/korean-content.ts`，用法見 `docs/development.md`）：`extract` 讀 repo 外面的原始檔（路徑當參數，原始檔不進 repo，只讀不執行），對國立國語院的學習用詞彙目錄與韓國語基礎辭典（同形詞對不出來的寫在 `MANUAL_MATCH`）；中文由 AI 轉繁體與台灣用語、另一個 AI 盲審後交給 `build`；`check` 檢查格式、id、簡體字（`src/dev/korean-simplified.ts`）與「·」。不要手改 `lib/content/vocab/` 的 JSON（課程的 `lessons.json` 例外，見下面的課）。
- **`lib/content/LICENSE.md` 不能刪**：詞庫是 CC BY-SA 2.0 KR 的衍生資料，不在 MIT 範圍內；改了來源或處理方式要一起改它與 README 的〈第三方聲明〉。
- 詞庫是靜態檔：`vocab/a-*.json` 每檔約 200 詞，瀏覽器用 `vocab/loaders.ts` 的 `import()` 只載入這一輪要用的檔（每檔一個 chunk，`/_next/static` 不用登入就讀得到，內容都是開放授權的資料）；`vocab/index.json` 只在伺服器讀（`lib/vocab-index.ts`：驗證卡片 id、照順序挑新單字），client 元件不能 import 它。
- 間隔複習是 `lib/srs.ts` 的 SM-2（學習中 1 分鐘、10 分鐘，畢業 1 天、簡單 4 天，熟練度 2.5 起、最低 1.3，忘記時重新學習 10 分鐘、回來是 1 天），瀏覽器算按鈕下面的時間，伺服器照作答時間重算，兩邊同一份；測試照手算的天數寫。
- 作答先存在瀏覽器（`web/pending-answers.ts`，key `allhub:korean:pending:<使用者 id>`，換人登入不會送到別人的帳號），一輪結束、按結束、累積 50 題、頁面藏起來（`keepalive`）時整批 POST `/api/korean/sync`（`web/routes/sync.ts`，`withJsonBody`，body 是 strict 的 zod，不收 user id，最多 500 題）。不用 Server Action：藏起來時要 keepalive、送完不重繪，作答太多也不寫操作紀錄；每日新單字的設定照舊用 Server Action。
  - 伺服器（`service/sync.ts`）：`lockUserRow(…, "no key update")` 讓同一個人的同步排隊，照作答時間排序、從資料庫現在的列重算；作答時間不晚於 `last_reviewed_at` 的跳過（重送與兩台裝置交錯不會算兩次），不認得的卡與時間超出往前 14 天、往後 5 分鐘的那一題丟掉；同一個交易累加 `korean_days`、更新連續天數、刪掉自己 400 天前的 `korean_days`。成功寫入才 `expireTags()`。
  - 送不出去就留在瀏覽器，學習首頁的「今日複習」寫「N 題待存檔」，打開時再送一次。
- 連續天數：那一天（台北日期）至少複習一張或上完一課就算，存在 `korean_settings`；顯示時在快取外面用今天判斷（最後一次是今天或昨天才算還在，`lib/rules.ts` 的 `liveStreak()`）。另一台裝置晚送的較早日子不改連續天數。
- 快取（`service/cached.ts`）：`cachedSummary`（到期張數照台北日期分組、最近 14 天、學過幾張、設定）首頁卡片與學習首頁共用，「今天」在快取外面用目前的台北日期挑（`web/korean-view.ts`）；`cachedDueCards(userId, 今天)`、`cachedLearnedIds` 給複習頁。
- 畫面：站長選的「韓紙書房」整頁主題 `.theme-korean`（`web/theme.css`、`web/page-background.css`，只換 CSS 變數，導覽列維持全站的樣子）：淺色米白紙配墨色字、深色暖墨色，主色丹青青綠、點綴朱紅，韓文大字用明朝體（系統字型，不載入外部字型），字卡底下是原稿紙格線、右上角朱紅的印章寫詞性的第一個字。元件樣式在 `web/korean.css`，class 前綴 `kr-`。模組的品牌色是 `teal`。首頁不換主題，卡片標題列的圖是 `public/images/scenes/banner-korean.svg`（白字，照全站卡片的做法畫成暮色）。
  - 朗讀用瀏覽器的 `speechSynthesis`（`web/speech.ts`，`speak(text, rate)` 平常 0.9、聽音選字的慢速 0.7），優先挑裝置上的韓文語音；沒有時按下去跳「這台裝置沒有韓文語音」（`speak-button.tsx` 的 `useSay()`，字母格、課與字卡共用）。
  - 字卡：空白鍵翻面、1–4 評分（`listenPageKeys()`，有彈出層時不處理）；「再一次」與學習中的卡排到這一輪的最後。例句來源寫在 i 圓圈。
  - 課程地圖（`web/korean-view.ts` 的 `courseView()`）：前四段來自 `lib/lessons.ts` 的 `COURSE_STAGES`（字母、收音與發音規則、文法 1 級的基本句型與時間與否定），每一課一顆膠囊連到那一課；課不鎖順序（站長的決定，2026-12-04），及格的（`completed_at` 不是 null）打勾，照順序第一個還沒及格的是建議的下一課（主色），它那一段的編號是朱紅；文法 2 級（`LOCKED_STAGES`）寫「之後開放」；文法課的膠囊只寫文法形式，報讀器念完整的名稱。右欄多一張字母表的入口。「單字庫」卡片最下面連到 GitHub 上的 `LICENSE.md`。
- 字母表（`hangul-page.tsx`）：子音、母音、收音、組字四個分頁是連結（`?tab=`，`.kr-tabs` 讓選到的連結長得跟 `segmented` 按下去一樣），字母表本身不算進度。字母的資料在 `lib/content/hangul.json`，組字、拆字、收音的代表音、單獨念時的念法與羅馬拼音在 `lib/hangul.ts`（Unicode 的音節公式 `0xAC00 + (初聲 × 21 + 中聲) × 28 + 終聲`，不用套件；測試照 Unicode 的碼位與標準發音法）。單獨念字母時語音會念成名稱，子音念配 ㅏ 的字、母音念配 ㅇ 的字（`sayJamo()`）。組字與拆字是 `web/components/syllable-workshop.tsx`。
- 課（第二階段起，`lib/content/lessons.json` 是字母 5 課＋發音規則 10 課，`lib/content/grammar.json` 是文法 1 級 24 課，見下面的文法課）：
  - 形狀與共用的規則在 `lib/lesson-rules.ts`（畫面也能用）：`buildQuestions()` 產生一輪的題目（聽音選字照組輪流、同一組出完才重複；怎麼念的選項打亂），**在伺服器產生好再交給畫面**，hydration 才對得上；`answerPractice()` 第一次答錯的排到最後再出一次（只再出一次）；`practiceScore()` 是第一次就答對的比例、四捨五入，`PASS_SCORE` 80 分算完成。
  - 內容只在伺服器讀（`lib/lessons.ts`），頁面把那一課的說明與題目交給 `web/components/lesson-player.tsx`，client 元件不能 import `lib/lessons.ts`。
  - 課的 id 發出去就不改（`lesson:<課 id>` 是進度表的 key）：`lib/content/lessons.lock` 只增不減，拿掉的課放 `lessons.json` 的 `retired`。
  - 說明、中文、干擾選項與解說由 AI 在開發時寫進 `lessons.json`（不經 build），例詞與題目的念法照韓國語基礎辭典、每個記 `krdict:<詞條編號>`：改完跑 `node src/dev/korean-content.ts check` 與 `verify-pron <辭典資料夾>`；`quiz-export` 輸出只有題目與選項的檔給另一個 AI 盲審，結果寫進每課的 `review`（一輪一筆，記日期、模型、看了哪些題目、提出幾個問題與怎麼處理，不刪；標題旁的 i 圓圈有紀錄才寫「題目經另一個 AI 盲審」）。2026-12-04 盲審三輪，每一輪都是新的一個 Claude Opus 5.5、只拿到題目與選項：第 1 輪看全部 15 課，第 2、3 輪只看改過與新加的題目。`content.test.ts` 另外拿詞庫裡同一個詞條的發音交叉核對。
  - 怎麼念的選項一律是音標形式（`korean-content.ts` 的 `phoneticProblems()`，照標準發音法：收音只有 7 個代表音，沒有一念就會連音、變硬音、鼻音化、激音化、流音化或 ㄹ 念成 ㄴ 的連接），不然照韓文讀法念出來會跟答案或另一個選項一樣（第一輪盲審抓到 14 題有兩個正確答案）；念起來一樣的母音當成重複（`soundKey()`）。干擾選項寫真的會犯的錯（沒套規則、套錯規則、收音念錯），不放原本的拼寫。
  - 聽音選字的一組四個字，念起來一樣的（애 에、얘 예、왜 외 웨）不放在同一組。
  - 選項答完不用 `disabled`（全站停用的樣子會把對錯的顏色變淡），改成不理會再按。
- 文法課（第三階段，站長定的課綱：文法 1 級兩段各 12 課，2026-12-04）：
  - 放在 `grammar.json`（跟 `lessons.json` 同樣的形狀，一樣只在伺服器讀、共用 `lessons.lock`）：`lessons.json` 用了辭典的念法，整份是 CC BY-SA，文法課是自己寫的與 Tatoeba（CC BY 2.0 FR）的句子，授權不同所以分開放。課的 id 是 `grammar-<形式>`，`stage` 3 是基本句型、4 是時間與否定。
  - 一課是「怎麼接」（說明＋變化表 `table.conj`，`highlight` 的欄標主色）、例句 `sentences`（3–6 句，`mark` 是要標色的形式，每個都要含這一課 `forms` 裡的一個；`src` 是 `tatoeba:<句子 id>` 加作者 `by`，或 `ai`；畫面每句旁的 i 圓圈寫來源）與練習 5–8 題：`choice` 看中文選韓文、`fill` 句子裡的 `___` 從選項選一個（不打字）、`order` 點詞塊排成句子（`chunks` 照答案的順序寫，`accept` 是語序可以換時也算對的句子）。
  - 例句優先用 Tatoeba 的韓文原句，不改字，中文自己重寫成繁體與台灣用語；改完跑 `check` 與 `verify-tatoeba <Tatoeba 資料夾>`（句子與作者要跟原始檔一樣）。
  - 盲審分兩步：`quiz-export <檔> grammar-` 只有題目與選項，`content-export <檔> grammar-` 是說明、變化表與例句；結果寫進 `review` 後，i 圓圈寫「說明與題目由 AI 撰寫 經另一個 AI 盲審 有錯請回報站長」。2026-12-04 盲審三輪（每輪是新的一個 Claude Opus 5.5，第一步只拿題目與選項自己作答，第二步才看說明、變化表與例句）：第 1 輪看全部 24 課，第 2、3 輪只看改過的題目與課；照課的順序，例句只用前面教過的文法，沒教過的固定說法在說明裡寫出來。內容有錯時成員直接告訴站長，不做回報功能；不找母語者抽查（站長的決定）。
  - 分數、完成與進度跟字母課一樣（80 分、答錯的最後再出一次、`lesson:<課 id>`），文法練習第一版不進間隔複習。
- 課的分數跟作答走同一套：先存在瀏覽器（`allhub:korean:pending-progress:<使用者 id>`），做完馬上整批送 `/api/korean/sync` 的 `progress`（最多 100 筆，item 不認得或時間超出範圍的丟掉並回報）；伺服器（`service/sync.ts` 的 `syncStudy()`）在同一個交易裡：最高分取大的、次數加一、第一次及格記 `completed_at`；`updated_at` 記瀏覽器記下的上課時間，不晚於它的是重送或另一台裝置晚送的，不再算；那一天的 `korean_days.lessons` 加一、連續天數也算（上完一課算那天有學）。寫入課的分數後讓 `korean:progress` 失效；`cachedProgress()` 給課程地圖與課的頁面。
