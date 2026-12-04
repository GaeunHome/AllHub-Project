# 韓文學習（規劃）

> **狀態：第一到三階段做完，第四階段（跟讀）還沒做。** 第一階段（單字複習，#31）在 v1.6.0 上線；第二階段（韓文字母與發音規則，#39）與第三階段（文法 1 級 24 課，#40）在 v1.7.0 上線。站長已經選了視覺方向 B 並決定了大部分的〈待決定〉，見下面〈已經決定〉。做好的部分已經寫進 `docs/modules.md` 的〈韓文學習〉、`docs/architecture.md`、`.claude/rules/` 與 `src/modules/korean/CLAUDE.md`，這份留著給第四階段；四個階段都上線後刪掉這份。

## 已經決定（站長）

- 模組名稱「韓文學習」，模組 id 建議 `korean`（資料夾、表名前綴 `korean_`、cache tag、`allhub:korean:` 的瀏覽器 key 都用它；要換的話在第一個 PR 之前決定，之後換要搬資料表）。
- 從頭寫：參考一個日文學習 App 的功能概念（間隔複習、每日新單字、連續天數、錯題再出、跟讀的 A/B 比對、AI 寫的內容要另外審查並標示），不搬它的程式碼、文件與資料。
- 範圍：單字複習（間隔複習）、韓文字母與收音、發音規則、文法課、跟讀。
- 進度跟著帳號、跨裝置同步：存資料庫、依使用者分開（照 `.claude/rules/multi-user.md`）。詞庫與課程全站共用，跟著程式碼放成靜態檔，不佔資料庫。
- 省額度：詞庫用瀏覽器動態 `import()` 的靜態 chunk；語音用瀏覽器的 `speechSynthesis`；作答先存在瀏覽器、整批寫入；不加排程；0 個外部服務、0 個新套件。
- 跟讀要用麥克風：站長同意把全站 `Permissions-Policy` 的麥克風打開（做法與原因見〈跟讀的做法與隱私〉）。
- 模組 id 是 `korean`，CSS 的 class 前綴是 `kr-`。
- **視覺：B 韓紙書房**。整頁主題 `.theme-korean`，做法照理財的 `.theme-savings`：只換 CSS 變數、導覽列維持全站的樣子、`PageTheme` 包住。淺色是米白紙配墨色字，深色是暖墨色；主色丹青青綠，點綴朱紅；韓文大字用明朝體（系統字型，不載入外部字型、不放字型檔）；字卡與字母表底下有淡淡的稿紙格線。模組品牌色 `ModuleAccent` 新增 `teal`。畫面不用灰色的說明字（說明收進 i 圓圈）、不用「·」串字、小標籤越少越好。
- **語音**：語音辨識只在能保證本機辨識的瀏覽器提供（第四階段的事）。朗讀用 `speechSynthesis`（ko-KR），優先挑本機的語音；裝置沒有韓文語音時寫「這台裝置沒有韓文語音」。
- **中文意思**：辭典的簡體中文由 AI 轉成繁體與台灣用語，再由另一個 AI 盲審；辭典沒有中文的詞先不收。
- **第一批詞庫**：國立國語院學習用詞彙目錄的 A 級（982 詞），對到韓國語基礎辭典。
- **複習演算法**：SM-2，參數照〈單字複習〉。每日新單字預設 10 個，可以選 5／10／15。
- **文法練習第一版不進間隔複習**（只記每課的最高分，沒有 `g:` 開頭的卡）。
- **首頁卡片**寫今天要複習幾張，放 `compact`；「今天要注意」照規劃的做法不放（這個模組不發通知，沒有 `home-notices.tsx`）。
- **`korean_days`** 照規劃留 400 天，寫進 `.claude/rules/data-retention.md`。

## 功能

### 單字複習（間隔複習）

- **牌組**：詞庫的單字照等級排好順序（初級 A → B → C），每天從還沒學過的單字裡拿出「每日新單字」個（預設 10 個，可選 5／10／15，存在 `korean_settings`），加上今天到期的舊卡一起複習。詞庫的單字不會一次全部到期，只有學過的才進複習。
- **一張卡**：正面是韓文與發音按鈕（`speechSynthesis` 念出來），按「看答案」或點卡片翻面；背面是中文意思、發音（例如 `[학꾜]`，有發音規則時接到那一課）、詞性、一句例句（韓文＋中文，可以念）。例句的來源寫在 i 圓圈裡。
- **四個評分**：再一次／困難／記得／簡單，按鈕下面寫這個選擇下次多久後再出現（1 分鐘、6 分鐘、3 天、8 天這類）。電腦上可以按 1–4，空白鍵翻面。「再一次」的卡在同一輪的最後再出一次。
- **演算法**：寫成 `lib/srs.ts` 的純函式，瀏覽器（算按鈕下面的天數、決定這一輪的順序）與伺服器（寫進資料庫）共用同一份。建議用 SM-2 系的做法（學習中的步驟 1 分鐘、10 分鐘，畢業 1 天，簡單 4 天；熟練度 2.5 起、最低 1.3；忘記時回到重新學習）：公式公開、每一步可以用手算出答案寫測試，不用新套件。FSRS 比較準，但要 19 個預設權重、測試只能照程式抄答案，放進〈待決定〉。
- **作答先存在瀏覽器**：每答一題寫進 localStorage（`allhub:korean:pending:<使用者 id>`，key 帶使用者 id，同一台電腦換人登入時不會送到別人的帳號），在這些時候整批送出：一輪結束、按「結束」、累積 50 題、頁面藏起來（`visibilitychange` 的 hidden，用 `fetch(..., { keepalive: true })`）。送不出去就留著，下次打開模組時再送。畫面用 `chip` 寫「N 題待存檔」，不另外跳提示。
- **今天複習完了**：寫明天有幾張，提供「再學 5 個新單字」。
- **單字庫頁**：每個等級學了幾個、今天還能學幾個新的；可以把一個字標成「已經會了」（直接排到很久以後，不再當新卡）。

### 韓文字母、收音與發音規則

第二階段做完了，做法寫在 `src/modules/korean/CLAUDE.md` 與 `docs/modules.md`（字母表、組字、字母 5 課、發音規則 10 課、課程地圖的前兩段）。文法課沿用同一個課的頁面與 `korean_progress`。

### 文法課

第三階段做完了：文法 1 級 24 課（課綱照站長定的兩段各 12 課），做法寫在 `src/modules/korean/CLAUDE.md` 與 `docs/modules.md`。文法 2 級之後照同樣的格式加進 `grammar.json`。文法課的例句之後可以加進跟讀的句子清單。

### 跟讀

- 一次一句：句子（韓文大字、發音、中文）→「聽示範」（`speechSynthesis`，0.75 倍與 1 倍）→ 按大的紅色按鈕錄自己的聲音（`getUserMedia`＋`MediaRecorder`）→「重播比對」：示範與自己的錄音各一個播放鈕，加上「交替播放」→ 自己評「再練一次／差不多／很像」→ 下一句。
- 錄音只留在這個分頁的記憶體（Blob URL），不上傳、不存檔，換句或離開頁面時 `URL.revokeObjectURL()` 清掉。評分存在 `korean_progress`（每組句子一列，最近一次的自評與次數）。
- 語音辨識評分與隱私見〈跟讀的做法與隱私〉。

### 首頁卡片與學習首頁

- **首頁卡片**（`web/pages/home-card.tsx`，建議放 `compact`）：今天要複習幾張（大數字）、新單字幾個、大約幾分鐘、連續幾天、這週七天的圓圈；按鈕「開始複習」「今天的跟讀」。今天複習完了時改寫「今天複習完了」與明天要複習幾張。這個模組不發通知（`notifies: false`），所以沒有 `home-notices.tsx` 的項目（〈待決定〉：要不要在「今天要注意」放「還有 N 張沒複習」）。
- **學習首頁** `/korean`：今日複習（要複習、新單字、分鐘）、連續天數（最長紀錄）、課程地圖（字母 → 收音與發音規則 → 文法 1 級 → 2 級，每段寫幾課完成）、字母表與今天的跟讀的入口、單字庫的進度與每日新單字。
- **連續天數**：那一天（台北日期，`core/time.ts` 的 `taipeiDateKey()`）至少複習一張或完成一課就算；昨天沒做就歸零。存在 `korean_settings` 的 `streak_days`、`best_streak`、`last_study_on`，顯示時在快取外面用今天的日期判斷（最後一次是今天或昨天才算還在，照提醒與倒數的做法）。

## 畫面

樣稿另外給站長看（三個方向，各有首頁卡片、學習首頁、字卡複習、文法課、跟讀、字母表的寬螢幕與手機版，淺色深色都有）：

- **A 全站一致**：白底、深藍主按鈕，新增一個青綠的點綴色只用在圖示與小標籤。最省事、最符合全站簡潔中性的規則，缺點是每天要看的頁面沒有自己的氣氛。
- **B 韓紙書房（推薦）**：整頁主題，淺色是韓紙米白配墨色字、深色是暖的墨色；主色換成丹青的青綠，點綴用丹青紅；韓文大字用明朝體，字卡與字母表底下有淡淡的原稿紙格線。做法照理財的 `.theme-savings`：只換 CSS 變數、導覽列維持全站的樣子、首頁卡片只有標題列的背景圖不同。缺點是多一組主題變數；Windows、Android 沒有內建明朝體，會退回系統的韓文字型。
- **C 首爾地鐵**：白底配站名牌的深藍，課程地圖畫成地鐵路線圖（一段一條線、一課一站），字卡正面做成站名牌。方向感最強，缺點是跟交通模組的路線圖撞風格、手機上路線圖要改成直的而且很長（樣稿只展開目前這條線）。
- 三個方向共通：手機單欄、按鈕 44px、chip 22px；說明收進 i 圓圈，不用灰字、不用「·」串字；跟著全站的淺色深色切換；首頁不換主題。

## 分階段

每階段一個 PR，標題照 `<type>(<scope>): <簡述>`。**第一個 PR 帶唯一的一個 migration**，之後的 PR 不改資料表，所以可以在同一版或分好幾版發（一版最多一個 migration 的規則不會卡到）。

| 階段 | PR 標題 | 內容 | migration |
|---|---|---|---|
| 1 | `feat(korean): 韓文學習的單字複習` | 模組骨架（`info.ts`、`CLAUDE.md`、登記到 `modules/index.ts`）、四張表、作答同步的 API、`lib/srs.ts`、初級 A 的詞庫與授權檔、學習首頁（今日複習、連續天數、單字庫）、複習頁、首頁卡片、選定的視覺方向（B 或 C 的話含主題變數）、使用聲明與文件 | `0003_*`（四張表） |
| 2 | `feat(korean): 韓文字母與發音規則`（做完） | 字母表、組字練習、收音與發音規則的課、課程地圖的前兩段 | 沒有 |
| 3 | `feat(korean): 文法課`（做完） | 文法的課（說明、變化表、例句、練習；課的頁面、題目與分數沿用第二階段的 `lesson-player.tsx`、`lib/lesson-rules.ts`，題型多填空與排序）、1 級的課、內容檢查加進 `korean-content.ts` 的 `check` | 沒有 |
| 4 | `feat(korean): 跟讀` | 跟讀頁、`Permissions-Policy` 打開麥克風、`security.md` 與使用聲明、（決定要的話）語音辨識 | 沒有 |

- 詞庫的 B、C 級與文法 2 級可以之後用 `feat(korean): …` 的小 PR 加，只加靜態檔。
- 第一版上線前確認 migration 編號：v1.5.0 的資料夾到 `0002_drop_dividend_notices`，這個 PR 產生的是 `0003_*`；跟別的改資料表的 PR 撞號時照 `.claude/rules/deploy.md` 等發版後重新產生。

## 資料表

第一個 PR 的 migration 一次建好四張表，都是依使用者的表：`user_id` 是 `uuid NOT NULL`，外鍵指向 `core_users.id`、`on delete cascade`；`pgTable(...)` 後面加 `.enableRLS()`、不加 policy、不用 FORCE（`migrations.integration.test.ts` 自動檢查）；新表直接加，不動舊表，舊程式在新表上照常跑（先擴充，沒有收斂的部分）。

### `korean_cards`（每人每張學過的卡一列）

| 欄位 | 型別 | 說明 |
|---|---|---|
| `user_id` | uuid NOT NULL | 外鍵 `core_users`，cascade |
| `card_id` | text NOT NULL | 穩定的卡片 id（見下面），主鍵是 `(user_id, card_id)`，check 長度 40 以內 |
| `state` | smallint NOT NULL | 0 學習中、1 複習、2 重新學習（check 限定） |
| `step` | smallint NOT NULL default 0 | 學習中的第幾步 |
| `interval_days` | real NOT NULL default 0 | 目前的間隔 |
| `ease` | smallint NOT NULL default 2500 | 熟練度 ×1000（SM-2 的 EF），check 1300 以上 |
| `reps`、`lapses` | integer NOT NULL default 0 | 答了幾次、忘了幾次 |
| `due_at` | timestamptz NOT NULL | 下次出現的時間 |
| `last_reviewed_at` | timestamptz NOT NULL | 最後一次作答的時間（瀏覽器記下的作答時間，用來擋重送） |
| `known` | boolean NOT NULL default false | 使用者標了「已經會了」 |
| `created_at`、`updated_at` | timestamptz NOT NULL default now() | |

- 索引：`(user_id, due_at)`（今天要複習幾張、首頁卡片）。主鍵開頭是 `user_id`，刪除帳號的連帶刪除也用得到。
- 量：一個人學完初級到高級約 6,000 張，一列約 100 bytes（含索引約兩倍），5 個人全學完也只有幾 MB。
- **穩定的 card id**：`w:<韓國語基礎辭典的 target_code>`（辭典每個詞條的固定編號，同形異義詞也分得開），對不到辭典的詞用 `w:x<詞、詞性、義項編號的 sha1 前 10 碼>`。發音規則的練習卡 `p:<規則>-<編號>`、文法的練習 `g:<課 id>-<編號>`（要不要讓文法也進間隔複習放〈待決定〉）。
  - id 一旦發出去就不改、不重用：詞庫改了意思或例句，id 不變、進度保留；拿掉的詞在內容索引裡標 `retired`，伺服器不再收它的新作答，舊的列留著，畫面不顯示。
  - `lib/content/ids.lock` 記下所有發過的 id，測試檢查「只增不減、不重複」（答案來自已經上線的事實，不是照程式抄）。

### `korean_progress`（課、字母、跟讀的進度，每人每項一列）

| 欄位 | 型別 | 說明 |
|---|---|---|
| `user_id` | uuid NOT NULL | 外鍵 cascade |
| `item_id` | text NOT NULL | `lesson:g1-03`、`rule:liaison`、`shadow:set-01` 這類穩定 id，主鍵 `(user_id, item_id)` |
| `best_score` | smallint NOT NULL | 0–100（跟讀存最近一次的自評 0／50／100） |
| `attempts` | integer NOT NULL default 1 | |
| `completed_at` | timestamptz | 第一次及格的時間，還沒及格是 null |
| `updated_at` | timestamptz NOT NULL default now() | |

### `korean_settings`（每人一列，主鍵 `user_id`）

`daily_new`（smallint，5／10／15，default 10）、`streak_days`、`best_streak`（integer default 0）、`last_study_on`（date，台北日期，可以是 null）、`created_at`、`updated_at`。第一次打開模組時不建列，第一次存檔或改設定時 upsert。

### `korean_days`（每人每天一列，主鍵 `(user_id, day)`）

`day`（date，台北日期）、`reviews`、`new_cards`、`lessons`（integer default 0）。給「今天還能學幾個新單字」與連續天數用，之後也能畫每天的熱度圖。

- 保留 400 天（`core/retention` 不用，寫在模組的 `lib/rules.ts`）：**不加排程**，每次同步時在同一個交易裡順便刪掉自己超過 400 天的列（照 `core_rate_limits`「下次有人用時順便刪」的做法）。停用的人不會同步，資料凍結，恢復後下一次同步才清。要不要這張表、留多久放〈待決定〉。

### 擁有權與 IDOR

- 使用者 id 一律來自 session：同步的 API 用 `core/api-route.ts` 的 `withJsonBody(request, schema, { module: "korean" }, …)`（先擋跨站與不是 JSON，沒登入 401、沒權限 403），頁面與首頁卡片用 `requireModule("korean")`，送進 service 的第一個參數是登入者的 id；body 裡的任何 user id 欄位都不收（zod schema 是 strict）。
- 每一個讀寫都 `where user_id = <登入者>`；收 `card_id`／`item_id` 的寫入一律跟登入者的 id 一起當主鍵，寫不到別人的列。
- IDOR 測試（`service/__tests__/*.integration.test.ts`，`insertTestUser()` 建兩個人）：A 的 session 送 B 有的 `card_id`，只會建立或改到 A 自己的列，B 的列不變；A 讀不到 B 的到期數與連續天數；body 夾帶 `userId` 被 400 擋下；`src/__tests__/module-access.integration.test.ts` 加「被關掉韓文學習的人 POST 同步回 403」。
- `src/__tests__/account-deletion.integration.test.ts` 的 `seedEverything` 補四張表各一列（測試會從外鍵找出每張指向 `core_users` 的表）。
- 停用＝凍結：沒有排程、不發通知，停用的人本來就登不進來，資料保留，不用另外處理。

### 同步的 API

`POST /api/korean/sync`（`src/app/api/korean/sync/route.ts` 只轉接 `web/routes/sync.ts`）：

- body：`{ answers: [{ card, rating: 1–4, at }], progress: [{ item, score, at }] }`，一次最多 500 題、100 項進度；`at` 是瀏覽器記下的作答時間，只收現在往前 14 天到往後 5 分鐘（時鐘差太多的那一題丟掉、其他照收）。
- 伺服器先 `lockUserRow(tx, userId, "no key update")`，一次讀出這批卡現在的列，照 `at` 排序、用 `lib/srs.ts` 重新算（不信瀏覽器算好的結果），`at` 不晚於 `last_reviewed_at` 的跳過（重送與兩台裝置交錯都不會算兩次），最後一個 `insert … on conflict do update` 寫回；同一個交易更新 `korean_days`、連續天數、順便清 400 天前的 `korean_days`。
- 不認得的 `card`（不在內容索引、或 `retired`）整題丟掉並在回應寫出幾題沒收。
- 回應：這批卡的新狀態與伺服器時間（瀏覽器用來校正）。成功後 `expireTags()` 讓 `korean:cards`、`korean:progress`、`korean:settings`、`korean:days` 失效（Route Handler 用 `expireTags`，見 `.claude/rules/cache.md`），`*.cache*.test.ts` 加一列。
- 為什麼不用 Server Action：頁面藏起來時要 `keepalive` 送出、送完不要讓複習頁重繪；作答很多，不寫進操作紀錄（同 YouTube 續翻每批不記），設定的修改（每日新單字）照舊用 Server Action＋`runAction()`。

### 快取

- `service/cached.ts`：`cachedSummary(userId)`（今天以前到期的張數照台北日期分組、今天學了幾個新的、連續天數），`cachedProgress(userId)`，`cachedSettings(userId)`；tag 照 `<模組 id>:<資料表>`。首頁卡片與學習首頁共用同一份；「今天」在快取外面用目前的台北日期挑（過了午夜不會多算一天）。
- 詞庫與課程是靜態檔，不經伺服器快取。

## 詞庫與課程的檔案

- 位置：`src/modules/korean/lib/content/`（模組只能有 `web`、`service`、`data`、`lib`、`dev` 這幾層，`architecture.test.ts` 檢查；內容是純資料，放 lib，web 與 service 都能讀）。
  - `vocab/a-001.json`…：一個檔約 200 詞，一詞一個物件 `{ id, ko, pos, zh, pron, hanja?, level, ex?: { ko, zh, src, by? } }`（`hanja` 是漢字詞的原文，例如 `學校`；`src` 是 `krdict`、`tatoeba:<句子 id>` 或 `ai`，Tatoeba 的 `by` 是作者帳號）；6,000 詞大約 1.1 MB、gzip 後約 300 KB，切成約 30 個檔。
  - `vocab/index.json`：每個 id 在哪個檔、是否 `retired`（伺服器驗證 card id 用，約 60 KB，只在伺服器讀）。
  - `hangul.json`（字母、名稱、羅馬拼音、代表音節）、`rules/<規則>.json`、`grammar/<課 id>.json`、`shadow/<組>.json`。
  - `LICENSE.md`：每個來源的名稱、網址、授權、改了什麼（見〈授權〉），不能刪；`ids.lock`。
- 載入：client 元件用 `import()` 動態載入要用的那幾個檔（寫成產生好的對照表 `vocab/loaders.ts`：`{ "a-001": () => import("./a-001.json"), … }`，每個檔一個獨立的 chunk；不寫成樣板字串，打包工具對動態路徑的支援動工前先照 `node_modules/next/dist/docs/` 確認）。chunk 檔名有雜湊、`/_next/static` 由 CDN 給、瀏覽器永久快取，換內容時檔名跟著換。
  - `/_next/static` 不用登入就讀得到（`proxy.ts` 本來就排除），所以詞庫等於公開；內容都是開放授權的資料、沒有任何人的資料，可以接受。
- 產生：命令列工具 `src/dev/korean-content.ts`（照 `src/dev/relic-weights.ts` 的做法，用 node 直接執行）：讀站長下載到 repo 外面的原始檔（路徑當參數，原始檔不進 repo），整理成上面的 JSON、更新 `ids.lock`；`check` 子命令檢查格式與內容（見〈內容的產生與審查〉）。`docs/development.md` 的指令表加一行。

## 資料來源

查詢日期 2026-12-03。下面的數量是來源頁面寫的，標「未確認」的是頁面上查不到或沒有親眼看到檔案內容的。網站執行時不連這些來源：全部在開發時下載、整理成靜態檔。

**結論**：詞庫的主體用韓國語基礎辭典的整包下載（有中文對譯、發音、漢字詞的原文與例句），分級與先後照國立國語院的〈韓國語學習用詞彙目錄〉；例句加上 Tatoeba；文法課綱照〈國際通用韓國語標準教育課程〉附的等級清單；發音規則照〈標準發音法〉自己改寫。這幾份都可以改作，辭典是 CC BY-SA（衍生的詞庫檔整份要用同樣的授權），其他只要標出處。

### 會用的

| 來源 | 授權 | 改作、放進 MIT 的 repo | 下載 | 數量 | 用在哪裡 |
|---|---|---|---|---|---|
| 國立國語院〈한국어 학습용 어휘 목록〉（2003） | 公共누리（KOGL）第 1 類型：標出處就能用，可以商用、改作 | 可以：`LICENSE.md` 照 KOGL 的範例句型標出處，寫明不代表機關背書；違反條件授權自動終止 | 國立國語院網站「기타 자료」直接下載 xls／txt／hwp，免登入 | 5,965 詞：A 982、B 2,111、C 2,872；欄位有頻率順位、詞、詞性、簡短解釋、等級 | 單字的分級與先後順序（初級 A → B → C） |
| 韓國語基礎辭典 krdict | 文字是 CC BY-SA 2.0 KR；圖片、影片、聲音、發音檔「個別設定」，不在這個授權裡 | 可以改作與商用，**衍生的詞庫 JSON 整份要用 CC BY-SA 2.0 KR**（或照授權第 4 條第 2 款改用之後的版本，例如 4.0），跟 MIT 的程式碼分開放、附授權檔；不收音檔與圖片；自己寫的課文不跟辭典內容混在同一個檔 | 整包 JSON／XML／Excel 三個 zip（2026-11-19 版，63–85 MB），免登入；Open API 要用 email 申請金鑰（每天 50,000 次），用不到：開發時用整包 | 53,671 個詞目（單字 51,555、片語 1,120、文法與表現 996）、73,635 個義項；初級 2,546、中級 9,068、高級 37,024；例句總數未確認 | 詞卡的主體：中文對譯（**是簡體**，要轉繁體）、發音（`[학꾜]`）、漢字詞的原文（`學校`，對台灣的學習者很有用）、例句；`target_code` 當 card id；「文法與表現」條目當文法課的參考 |
| Tatoeba 的韓文句子 | CC BY 2.0 FR（韓文沒有 CC0 的句子）；音檔各自授權，不用 | 可以改作，沒有同樣方式分享的要求；每句保留句子 id 與作者帳號，標 CC BY 2.0 FR | 每週六更新的分語言檔（`kor_sentences_detailed`、`kor-cmn_links` 等，幾百 KB），不用帳號 | 韓文 16,028 句（母語者寫的 11,012 句）；直接跟中文對譯的 2,617 句，抽樣約六成是繁體（約 1,600 句），其他要轉繁體 | 例句、跟讀的句子 |
| 〈국제 통용 한국어 표준 교육과정 적용 연구（4단계）〉（2017）附的「詞彙、文法等級清單」xlsx | 報告頁標公共누리第 1 類型（出處標示） | 可以，拿來當課綱；說明與例句自己寫 | 國立國語院報告頁點附件下載（直接請求下載網址會被擋，要從頁面點） | 文法 336 項（1–6 級：45、45、67、67、56、56）、詞彙 10,635 個（2018 年〈새국어생활〉的表）；xlsx 實際筆數未確認（2024 年的一篇論文用 309 項） | 文法課的課綱與分級 |
| 〈표준 발음법〉（標準語規定第 2 部，文化體育觀光部告示 2017-13 號）、〈국어의 로마자 표기법〉（告示 2014-42 號） | 告示：韓國著作權法第 7 條第 2 款，國家的告示、公告、訓令不受保護；公共資料入口網的結構化版本標公共누리第 1 類型 | 條文可以自由引用、改寫；仍註明出處 | 國立國語院〈韓國語語文規範〉網站；公共資料入口網的 CSV（含用例） | 條文數未確認 | 收音與發音規則的課、字母表的羅馬拼音 |
| 〈한국어 표준 교육과정〉（2020，文化體育觀光部告示 2020-54 號） | 告示（同上），文化部頁面標公共누리第 1 類型 | 可以 | 文化部網站的附件 PDF（40 頁） | 1–6 級的目標與內容體系，沒有文法或詞彙清單 | 各級要學到什麼的描述 |

### 有條件可以用（先不用）

| 來源 | 授權與條件 | 為什麼先不用 |
|---|---|---|
| 우리말샘（opendict） | CC BY-SA 2.0 KR，但標了出處的用例著作權屬於原作者，不能收 | 125 萬個詞目，給母語者用的，對學習者太多；整包下載方式未確認 |
| 標準國語大辭典 | 同上；登入會員後才能整包下載（Excel） | 只拿來核對發音與標準詞形時再考慮 |
| Wiktionary／kaikki.org | CC BY-SA 4.0＋GFDL | 只有英文釋義；Wiktionary 的「Korean 5800」頻率表是抄國立國語院的清單，直接用原始檔 |
| KERIS「모두의 한국어」單字表（公共資料入口網） | 標「이용허락범위 제한 없음」 | 1,885 筆，釋義與例句的原始來源未確認 |
| Unicode Unihan（`kHangul` 欄位） | Unicode License V3，附授權聲明即可 | 辭典已經有漢字詞的原文，需要漢字逐字對照時再用 |
| Mozilla Common Voice 韓文 | CC0（從資料頁的摘錄，頁面沒有直接讀到） | 驗證過的錄音只有約 2.5 小時，跟讀照計畫用瀏覽器的語音 |
| Universal Dependencies 韓文樹庫 | CC BY-SA 3.0／4.0，部分原句的權利不明 | 不適合當例句 |
| kengdic | README 與資料檔寫的授權不一致（MPL 2.0 或 LGPL／CC BY-SA 3.0） | 授權不清、只有韓英，不用 |
| Wikidata 的韓文詞位 | CC0 | 只有約 1,300 個，幾乎沒有中文 |

### 不能用的

| 來源 | 原因 |
|---|---|
| TOPIK 考古題（國立國際教育院） | 找不到任何開放授權，題目有著作權 |
| 商業教材（Korean Grammar in Use、Talk To Me In Korean、How to Study Korean 等） | 保留所有權利；文法點的名稱是語言事實可以用，說明與例句一定要自己寫，不能照抄或改寫它們的內容 |
| 모두의 말뭉치、세종 말뭉치 | 申請制、要審核與約定書，使用期限受原始資料限制，頁面公告目前暫停申請；不能再散布 |
| AI Hub 的資料集 | 使用政策禁止提供、讓與、出借、販售，帶出國外要另外協議、只能用在學習 |
| 標公共누리第 4 類型的報告與教材（標準教育課程的其他幾份研究報告、韓國語教授學習샘터的詞彙資料、世宗學堂財團的教材詞彙） | 禁止商業利用與改作，不能整理成我們的格式 |
| GitHub 上沒寫授權的 TOPIK 單字表 | 授權不明；唯一標 MIT 的是重新整理國立國語院的清單，不能改變原資料的授權，直接用原始來源 |

### 中文意思要處理的事

- 辭典的中文對譯是簡體，轉成繁體算改作，要在 `LICENSE.md` 寫出來。兩種不用新套件的做法：開發時用 macOS 內建的 ICU 轉換（`Hans-Hant`，只能逐字轉），再由 AI 改成台灣用語並抽查；或直接由 AI 轉寫、另一個 AI 盲審。自動檢查擋簡體字（見〈內容的產生與審查〉）。
- 辭典沒有中文的詞（有多少未確認，要看整包的內容）：由 AI 依韓文釋義寫中文意思並標「AI 撰寫」，或先不收（〈待決定〉）。

### 引用網址（查詢日期 2026-12-03）

- 學習用詞彙目錄：https://www.korean.go.kr/front/etcData/etcDataView.do?mn_id=46&etc_seq=71
- 韓國語基礎辭典：著作權政策 https://krdict.korean.go.kr/kor/kboardPolicy/copyRightTermsInfo 、整包下載 https://krdict.korean.go.kr/download/downloadPopup 、Open API https://krdict.korean.go.kr/kor/openApi/openApiInfo 、統計 https://krdict.korean.go.kr/statistic/dicStat 、CC BY-SA 2.0 KR 全文 https://creativecommons.org/licenses/by-sa/2.0/kr/legalcode
- Tatoeba：下載 https://tatoeba.org/en/downloads 、使用條款 https://tatoeba.org/en/terms_of_use 、各語言統計 https://tatoeba.org/en/stats/sentences_by_language 、分語言檔 https://downloads.tatoeba.org/exports/per_language/kor/
- 標準教育課程：2017 第 4 階段 https://www.korean.go.kr/front/reportData/reportDataView.do?mn_id=207&report_seq=932 、2018〈새국어생활〉的表 https://www.korean.go.kr/nkview/nklife/2018_2/28_0203.pdf 、2020 告示 https://www.mcst.go.kr/site/s_notice/press/pressView.jsp?pSeq=18482
- 語文規範：標準語規定 https://korean.go.kr/kornorms/regltn/regltnView.do?regltn_code=0002&regltn_no=225 、羅馬字表記法 https://korean.go.kr/kornorms/regltn/regltnView.do?regltn_code=0004 、結構化資料 https://www.data.go.kr/data/15122678/fileData.do 、著作權法第 7 條 https://korea.legal/wiki/저작권법-제7조/ 、KOGL 第 1 類型 https://www.kogl.or.kr/info/licenseType1.do
- 우리말샘與標準國語大辭典的著作權政策：https://kdict.korean.go.kr/info/copyright
- Wiktionary／kaikki：https://kaikki.org/dictionary/Korean/index.html 、https://en.wiktionary.org/wiki/Wiktionary:Copyrights
- KERIS 單字表 https://www.data.go.kr/data/15133656/fileData.do 、Unihan https://www.unicode.org/license.txt 、Common Voice https://github.com/common-voice/cv-dataset 、kengdic https://github.com/garfieldnate/kengdic 、UD https://github.com/UniversalDependencies/UD_Korean-GSD
- 不能用的：TOPIK https://www.topik.go.kr/ 、How to Study Korean https://howtostudykorean.com/ 、모두의 말뭉치 https://kli.korean.go.kr/main/requestMain.do?lang=en 、AI Hub https://www.aihub.or.kr/intrcn/guid/usagepolicy.do 、韓國語教授學習샘터 https://klp.korean.go.kr/kcenter/licensePolicy.do 、世宗學堂財團的資料 https://www.data.go.kr/biz/dcat/metadata/15159387.do 、第 4 類型的報告 https://www.korean.go.kr/front/reportData/reportDataView.do?mn_id=207&report_seq=581

## 授權檔、使用聲明與文件要改的

### 授權檔

- `src/modules/korean/lib/content/LICENSE.md`（不能刪，`CLAUDE.md` 寫明）：每個來源一段，寫名稱、網址、授權與條款網址、取得日期、改了什麼（挑了哪些欄位、合併、補中文、切檔），以及這個資料夾裡哪些檔案是它的衍生物。
  - 詞表（KOGL 第 1 類型）：照 KOGL 的範例句型寫出處（「이 저작물은 공공누리 제1유형에 따라 국립국어원의 공공저작물을 이용하였습니다」加網址），寫明不代表國立國語院背書。
  - 辭典（CC BY-SA 2.0 KR）：衍生的 `vocab/*.json` 整份是 CC BY-SA 2.0 KR，寫出處、授權全文的網址、改了什麼（挑欄位、跟詞表合併、簡轉繁與台灣用語、切檔）；不收音檔與圖片。我們自己寫的課文（`grammar/`、`rules/`）不放辭典的內容，保持自己的授權。
  - Tatoeba（CC BY 2.0 FR）：每句例句在 JSON 裡留 `src: "tatoeba:<句子 id>"` 與作者帳號，`LICENSE.md` 寫授權與「中文翻譯有轉繁體」。
  - 語文規範（告示）：不受著作權保護，仍寫出處。
  - 文法課綱（KOGL 第 1 類型）：寫出處；課文是自己寫的，只用它的分級與排序。
- 程式碼照舊是 MIT；`lib/content/` 的資料不在 MIT 範圍內，照各自的授權（同 README 的〈授權〉：第三方素材不在 MIT 範圍內）。
- 網站上：學習首頁「單字庫」卡片最下面一個「資料來源與授權」連結，連到 GitHub 上的 `LICENSE.md`（照使用聲明連城市照片授權清單的做法）；詞卡的例句來源（Tatoeba 的句子 id 與作者、辭典、AI 撰寫）寫在例句旁的 i 圓圈。

### 文件與規則要改的（跟著各階段的 PR）

| 檔案 | 改什麼 | 階段 |
|---|---|---|
| `README.md` | 〈第三方聲明〉的〈資料來源〉加詞表、辭典、Tatoeba 各一行（授權寫清楚） | 1 |
| `docs/modules.md` | 開頭的模組數與清單、〈多人使用〉的表格加一列（每人一份：學習進度；共用：詞庫與課程）、〈首頁〉的卡片表格加一列、新的〈韓文學習〉一節（複習、字母與發音規則、文法課、跟讀、語音與隱私、資料來源） | 1，之後每階段補 |
| `docs/architecture.md` | 程式碼結構的模組清單、〈資料表〉加四張表、〈資料保留〉、〈安全〉的安全標頭（麥克風） | 1、4 |
| `docs/development.md` | 指令表加 `node src/dev/korean-content.ts` | 1 |
| `core/ui/terms-page.tsx` | 見〈跟讀的做法與隱私〉的使用聲明 | 1、4 |
| `src/modules/korean/CLAUDE.md` | 新建：card id 不能改、`LICENSE.md` 不能刪、內容只能用命令列工具產生、同步的規則、AI 內容的審查流程 | 1 |
| `.claude/rules/multi-user.md` | 依使用者的表的清單加四張表 | 1 |
| `.claude/rules/data-retention.md` | `korean_days` 留 400 天、同步時順便清；其他進度永久保留 | 1 |
| `.claude/rules/security.md` | 安全標頭的麥克風 | 4 |
| `.claude/rules/ui.md` | 選 B 或 C：主題頁的清單與 `MODULE_CSS_PREFIXES`；選 A：只有 `ModuleAccent` 多一個顏色 | 1 |
| `.claude/rules/cache.md` | 不用改（照一般的依使用者讀取）；同步的 Route Handler 用 `expireTags()` 是既有的規則 | — |
| `CLAUDE.md` | 不用改：規則表那一行「`src/modules/<id>/CLAUDE.md`」已經涵蓋新模組 | — |
| 測試的清單 | `architecture.test.ts` 的 `MODULE_CSS_PREFIXES`（有 CSS 時）、`account-deletion` 的 `seedEverything`、`module-access` 的 POST、`*.cache*.test.ts`、`security-headers.test.ts` | 1、4 |
| `CHANGELOG.md` | 只在站長的 `release/vX.Y.Z` PR 寫 | 發版 |

## 跟讀的做法與隱私

查證日期 2026-12-03，來源列在這一節最後。Chrome 的部分是讀原始碼得出的，沒有在瀏覽器裡實測，動工時要在真的裝置上確認。

### 預設的做法：錄音在瀏覽器內重播比對（不送任何地方）

- 按錄音時才 `getUserMedia({ audio: true })`（使用者手勢裡，不在打開頁面時要權限），`MediaRecorder` 錄成 Blob，`URL.createObjectURL()` 交給 `<audio>` 重播；換句、離開頁面、Activity 把頁面藏起來時 `stop()` 麥克風的 track 並 `revokeObjectURL()`。
- 格式交給瀏覽器（Chrome `audio/webm;codecs=opus`、Safari `audio/mp4`、Firefox `audio/ogg;codecs=opus`），只在同一個瀏覽器重播，不用轉檔。Safari／iOS 14.3、macOS Safari 14.1 起支援。
- 波形：錄完用 `decodeAudioData` 解碼畫成一條（Web Audio，不用套件）。示範是 `speechSynthesis` 念的，**它的聲音拿不到**（沒有 API 能把朗讀導進 Web Audio），所以示範那一條只能畫成「示範的長度」或不畫；語速可以用朗讀的開始與結束時間，跟錄音去掉頭尾靜音後的長度粗略比。
- 自評三個按鈕（再練一次／差不多／很像），結果存在 `korean_progress`。
- iOS 的限制：念句子與播放都要在點擊的處理函式裡開始；麥克風開著時播放常被切到聽筒、音量變小（WebKit bug 218012），所以重播前先停掉麥克風的 track。
- **不存錄音**（建議，也是這份的做法）：不上傳、不進資料庫或 Storage、不放 IndexedDB；關掉分頁就沒了。存錄音要多一個儲存服務、多一份要保護的個人資料（聲音），額度也會明顯變多。

### 語音辨識評分（可選，建議預設關）

各瀏覽器的 `SpeechRecognition` 實際把聲音送到哪：

| 瀏覽器 | 聲音送到哪 | 能不能要求只在裝置上辨識 |
|---|---|---|
| Chrome 桌面版 | 沒有裝置上的語言包時送 Google（`www.google.com/speech-api/full-duplex/v1`） | 139 起可以：`processLocally = true`，`SpeechRecognition.available()`／`install()`（使用者點按時下載約 60 MB 的語言包），原始碼的語言清單有 ko-KR；Linux 要 SSE4.1、Intel Mac 要 AVX |
| Chrome Android | 交給 Android 上 Google 的系統辨識服務，會不會上雲端從網頁看不出來（未確認） | 不行：`available()` 一律回 unavailable |
| Edge 桌面版 | Microsoft Azure（官方隱私白皮書寫明聲音會離開電腦，錄音不保存） | 正式版未確認（只有 Canary／Dev 開 flag） |
| Safari macOS／iOS | Apple 的語音辨識（跟聽寫同一套）；WebKit 在系統支援時要求裝置上辨識，但有實測回報會提示送 Apple、離線不能用，算「可能送 Apple」 | 沒有 `processLocally` |
| iOS 上的其他瀏覽器 | 有 `webkitSpeechRecognition` 物件，但 App 沒宣告用途時權限提示不會出現，可能不能用 | 沒有 |
| Firefox 桌面版 160 起 | 只在裝置上辨識，不支援雲端；韓文要下載約 785 MB 的多語模型（下載前會問） | 一律在裝置上 |
| Firefox Android | 不支援 | — |

- 規範與各家都沒有替網站把隱私顧好：Chrome 在 `processLocally = false`（預設）時，有語言包就在裝置上、沒有就送 Google，網頁分不出這次是哪一種，要保證不送雲端就一定要明確設 `true`。
- **建議**：
  1. 第 4 階段先只做錄音重播加自評，不做辨識（站長同意的只是麥克風，辨識是另一件事）。
  2. 之後要加辨識時：預設關，存成這台裝置的偏好（`allhub:korean:asr`）；只在 `processLocally` 可用時提供「裝置上的辨識」（Chrome 桌面版 139 起、Firefox 桌面版 160 起），第一次打開時說明要下載多大的語言包；拿不到裝置上的就不提供，**不自動退回雲端**。
  3. 站長若也要雲端辨識：打開前跳一次說明，寫出這個瀏覽器會把聲音送給哪一家（Google、Microsoft、Apple）、適用對方的隱私權政策，按同意才用；不同意照樣能錄音重播。
- 辨識結果只在瀏覽器裡跟原句比對（照韓文字母拆開比，`lib/hangul.ts`），標出少念或念錯的字；文字與分數都不送伺服器，只存自評。

### 朗讀（speechSynthesis）也要注意的

- 大部分平台的韓文語音在裝置上（macOS／iOS 的 Yuna 等、Windows 的 Heami、Android 的系統引擎）。**Chrome 桌面版的「Google 한국의」是雲端語音**（`localService` 是 false），要念的句子放在網址裡送到 Google；Edge 名稱有「Online (Natural)」的語音會送 Microsoft。送出去的只有課文，沒有使用者的資料，但對方看得到 IP。
- 做法：優先挑 `localService` 為 true 的 ko 語音；只有雲端語音時照樣能用，設定裡的語音選單把它標成「線上語音（句子會送到 Google）」。使用聲明寫一句。
- 偵測：`getVoices()` 一開始可能是空的，先呼叫一次、聽 `voiceschanged`、再等 1–2 秒，還是沒有 ko 開頭的語音（Chrome Android 可能是 `ko_KR`，先把底線換成連字號）就寫「這台裝置沒有韓文語音」，並說明怎麼在系統設定加；Linux 常常沒有。

### Permissions-Policy

- 現在：`next.config.ts` 全站 `microphone=()`，`src/__tests__/security-headers.test.ts` 檢查它是 `()`。
- **改成全站 `microphone=(self)`**（站長同意）：同源的頂層頁面可以要求麥克風（仍要使用者同意），跨網域的 iframe（YouTube 播放器、Geetest）一律拿不到，就算 iframe 寫了 `allow="microphone"` 也一樣；明寫 `(self)` 比整個不寫還嚴。
- **為什麼不能只開 `/korean/*`**：policy 跟著文件走，是載入那一頁時從回應標頭算出來的；App Router 用 `<Link>` 換頁不會建立新文件，從首頁點進 `/korean` 時沿用的是首頁那份 `microphone=()`，`getUserMedia` 會丟 `NotAllowedError`。只有直接開網址或重新整理才會生效，很容易被之後新增的一個連結弄壞。
- `SpeechRecognition` 的 `start()` 也受 `microphone` 管；另一個 policy `on-device-speech-recognition`（只管 `available()`／`install()`）預設就是 `self`，不用寫，也不要加進 `()`。
- 只有 Chromium 系（Chrome、Edge、Samsung Internet）看這個標頭，Safari 與 Firefox 不支援，兩邊都不受影響。
- 要一起改的：`next.config.ts` 那一行、`security-headers.test.ts`（麥克風是 `(self)`，相機、定位照舊是 `()`）、`.claude/rules/security.md` 安全標頭那一點（「關掉相機、定位這類用不到的，麥克風只開給自己的網域（韓文學習的跟讀，站長同意的）」）、`docs/architecture.md`〈安全〉的安全標頭。

### 使用聲明（`core/ui/terms-page.tsx`）要加的

- 第一節：介紹的功能清單加「韓文學習」。
- 第二節：「韓文學習：學過的單字與下次複習的時間、課程與跟讀的分數、每天學了多少、連續天數與每日新單字的設定；作答在存檔前先暫存在你的瀏覽器。」保存多久加「韓文學習的進度：留到你刪除帳號；每天的學習量留 400 天」。
- 第四節：「韓文學習的發音用你的裝置或瀏覽器內建的語音，大多在你的裝置上念；Chrome 的 Google 語音與 Edge 的線上語音會把要念的句子送到 Google 或 Microsoft（只有課文）。」「跟讀的錄音只留在你的瀏覽器分頁裡，不上傳也不保存，換句或關掉頁面就刪掉。」（做了辨識的話再加「語音辨識只在你自己打開時使用，…會送到哪裡」）「詞庫與課程的資料來源與授權見〈授權〉。」
- 第六節：刪除帳號時一起刪除的清單加「韓文學習的進度」。

### 來源（查詢日期 2026-12-03）

- Web Speech API 規範（隱私、`processLocally`、`start()` 要求 microphone 權限）：https://webaudio.github.io/web-speech-api/
- MDN：https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API 、https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally
- Chrome 的裝置上辨識：https://groups.google.com/a/chromium.org/g/chrome-ai-dev-preview-discuss/c/Rlyc2uAsFCY 、雲端端點 https://chromium.googlesource.com/chromium/src/+/HEAD/content/browser/speech/network_speech_recognition_engine_impl.cc 、Android 不支援 https://chromium.googlesource.com/chromium/src/+/HEAD/chrome/browser/speech/on_device_speech_recognition_impl.cc 、語言清單 https://chromium.googlesource.com/chromium/src/+/HEAD/components/soda/soda_installer.cc
- Chrome 的 Google 雲端語音：https://chromium.googlesource.com/chromium/src/+/HEAD/chrome/browser/resources/network_speech_synthesis/mv3/manifest.json
- Edge：https://learn.microsoft.com/en-us/microsoft-edge/privacy-whitepaper 、https://learn.microsoft.com/en-us/microsoft-edge/web-platform/speech-recognition-api
- Safari：https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/speech/cocoa/WebSpeechRecognizerTask.mm 、https://blog.addpipe.com/apple-speechanalyzer-api/ 、https://bugs.webkit.org/show_bug.cgi?id=239816
- Firefox 160：https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/160
- MediaRecorder：https://webkit.org/blog/11353/mediarecorder-api/ 、iOS 音量 https://bugs.webkit.org/show_bug.cgi?id=218012
- 朗讀的聲音拿不到：https://lists.w3.org/Archives/Public/public-speech-api/2017Jun/0001.html
- Permissions Policy 規範（policy 跟著文件）：https://w3c.github.io/webappsec-permissions-policy/ 、瀏覽器支援 https://github.com/mdn/browser-compat-data/blob/main/http/headers/Permissions-Policy.json
- Next.js 站內換頁不重新載入：https://nextjs.org/docs/app/getting-started/linking-and-navigating#client-side-transitions

## 內容的產生與審查

文法課、發音規則的說明、對不到中文的詞義與補的例句由 AI 產生。網站本身不呼叫任何 AI（沒有 API Key、沒有外部服務），內容在開發時用 Claude Code 的對話產生，存成上面的 JSON 跟著程式碼進 PR。

1. **課綱**：先列出每一級的文法點（名稱、等級、前置的課），站長看過再寫課文。
2. **產生**：一個 AI 照固定的 JSON 格式一課一個檔寫：說明（繁體中文、台灣用語）、變化表、3–6 句例句、5–8 題練習與每題的解說。例句優先用 Tatoeba 裡人寫的句子（`src: "tatoeba:<句子 id>"`），找不到才自己寫（`src: "ai"`）。
3. **自動檢查**（`node src/dev/korean-content.ts check`，CI 也跑同一套的測試）：JSON 格式、id 不重複、`ids.lock` 只增不減；每句例句真的含這一課的文法形式；韓文欄只有韓文字母與標點；中文欄沒有簡體字（對照一份常見簡體字表）與「·」；選擇題的答案在選項裡、選項不重複；發音規則的例詞念法等於韓國語基礎辭典的發音欄位（答案來自程式外的資料）；句子長度在上限內。
4. **盲審**：另一個 AI 只拿到題目與選項、不給答案與解說，自己作答；再請它逐句檢查說明有沒有錯、韓文自不自然、中文翻譯對不對。答案對不上或它提出問題的題目，回到第 2 步改，或列給站長決定。審查結果記在每課的 `review` 欄（審查日期、模型、提出幾個問題、怎麼處理），不刪。
5. **畫面標示**：課名旁的 i 圓圈寫「AI 撰寫 經另一個 AI 盲審 有錯請回報站長」；詞卡上 AI 補的中文意思或例句，在例句來源的 i 圓圈寫「AI 撰寫」。不另外加小標籤。
6. 有錯時：成員告訴站長，站長開 `fix(korean): …` 的 PR 改 JSON，id 不變、進度保留。

## 額度

照「5 人、每人每天 15 分鐘」估算，照這份的做法（詞庫是靜態 chunk、語音用瀏覽器內建的、作答整批寫入、不加排程、不存錄音），Vercel Hobby 與 Supabase Free 的每一項額度都用不到 1%（估算的結論，數字不在這裡重算）。會讓用量明顯變多、所以不採用的做法：每答一題就寫一次資料庫、詞庫放資料庫每次查、錄音上傳到 Storage、伺服器呼叫 TTS 或語音辨識服務、加每天的提醒排程。

## 測試

照 `.claude/rules/code-style.md`，只寫答案來自程式以外的：

- `lib/srs.ts`：照 SM-2 公開的公式手算幾組作答序列的間隔與熟練度（例如新卡按「記得」兩次、忘記一次後再記得）。
- `lib/hangul.ts`：組字與拆字對照 Unicode 標準的碼位（`가` 是 U+AC00、`힣` 是 U+D7A3、`한` 拆成 ㅎ ㅏ ㄴ）。
- 內容：`ids.lock` 只增不減、id 不重複、每個例句的來源欄位有值、發音規則的例詞念法跟辭典一致。
- 同步（整合測試，PGlite）：IDOR（上面列的）、重送同一批只算一次、兩台裝置交錯送出照作答時間算、不認得的 card id 與時間超出範圍的被丟掉、超過 500 題回 400、沒登入 401、模組被關掉 403、跨站 403；連續天數跨過台北午夜（UTC 16:00）時算對；`korean_days` 超過 400 天的被清掉、別人的不動；SQL 裡的時間是 ISO 字串（照 YouTube 的 `dateParams` 檢查送出的參數）。
- 快取：同步讓哪些 tag 失效加進 `*.cache*.test.ts`。
- 安全標頭：`security-headers.test.ts` 改成「麥克風只開給自己的網域 `(self)`，相機、定位照舊關掉」（站長同意的需求改變，不是為了通過而放寬）。
- E2E（`next dev`＋假伺服器，照 `.claude/rules/testing.md`）：一輪複習、離線時作答留在瀏覽器、恢復後送出；跟讀用 Chrome 的假麥克風（`--use-fake-device-for-media-stream`、`--use-fake-ui-for-media-stream`）確認錄音與重播的流程，驗證完關掉瀏覽器與伺服器、刪掉暫存檔。

## 待決定

站長在動工前定了大部分（見〈已經決定〉）；原本剩下的兩項在 2026-12-04 決定了：

1. **錯誤回報**（已決定）：成員發現內容有錯時直接告訴站長，不做回報功能；i 圓圈寫「AI 撰寫 經另一個 AI 盲審 有錯請回報站長」（有盲審紀錄才寫盲審那段）。
2. **要不要找會韓文的人抽查**（已決定）：不找，靠 AI 盲審到沒有問題為止。

## 第一階段的備註

- 「已經會了」的欄位（`korean_cards.known`）已經在表裡，標記的按鈕等單字庫頁再做。
- 詞表 A 級 982 個詞實際收了 962 個：對不到辭典的 4 個（詞表把 그래、그래서 另外列成「分析不能」的縮寫形，辭典裡沒有中文；남대문시장 辭典沒有；거（것的口語）辭典的詞條對不上）、辭典沒有中文的 16 個（있다、하다 這類補助用言，계시다，씨 等）。

## 第二階段的備註

- 同步的 API 加了 `progress`（`lesson:<課 id>` 的分數），`korean:progress` 開始用；上完一課也算那天有學（`korean_days.lessons` 加一、連續天數也算），規劃原本只寫「複習一張就算」。
- 課的頁面是一頁：左邊說明、右邊練習（樣稿的頁數條改成練習的進度，一題一格）；字母課練「聽音選字」、發音規則課練「這個詞怎麼念」，答錯的在最後再出一次，第一次就答對的比例 80 分以上算完成。
- 練習題的盲審做了三輪（2026-12-04，每一輪是新的一個 Claude Opus 5.5，只看題目與選項）：第 1 輪抓到 14 題有兩個正確答案，因此加了「選項要是音標形式、念起來不能一樣」的自動檢查；第 2 輪換掉聽起來太像、太冷僻與太弱的干擾項；第 3 輪沒有必須改的。紀錄在 `lessons.json` 各課的 `review`。文法課照同樣的做法。
- 跟讀的入口卡片（學習首頁的「今天的跟讀」）等第四階段再放。

## 第三階段的備註

- 文法課放在 `lib/content/grammar.json`，不跟 `lessons.json` 放一起：`lessons.json` 用了辭典的念法，整份是 CC BY-SA；文法課是自己寫的與 Tatoeba（CC BY）的句子，規劃也說自己寫的課文不跟辭典內容混在同一個檔。兩個檔一樣只在伺服器讀，課的 id 共用 `lessons.lock`。
- 練習三種：選擇題、填空（從選項選）、排序（點詞塊）；韓文語序可以換的排序題把換過的順序寫進 `accept`，也算對。
- 例句 104 句，Tatoeba 59 句、AI 45 句（盲審後換掉了翻譯腔、半語或用到還沒教的文法的 Tatoeba 句子；照課的順序，例句只用前面教過的文法，固定說法在說明裡寫出來）；Tatoeba 的中文翻譯常是簡體或大陸用語，中文都重新寫。
- 盲審分兩步：題目與選項（`quiz-export`）、說明變化表與例句（`content-export`），紀錄寫進各課的 `review`。2026-12-04 做了三輪：第 1 輪提出 40 個問題（有兩個正確答案、排序的其他語序、說明與例句），第 2 輪 23 個、第 3 輪 11 個，都改了；第 3 輪的題目沒有必須改的。
