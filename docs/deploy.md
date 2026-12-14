# 部署

這頁說明怎麼把 AllHub 部署到 Vercel Hobby 與 Supabase 免費方案、升級與回滾、部署保護、防機器人、邀請成員與管理帳號，以及換成自己的網域。每個密鑰的細節見 [密鑰管理](secrets.md)。

## 部署架構

```text
你的電腦
├─ 開 PR、合併 ───▶ GitHub（AllHub-Project）
│                    ├─ ci.yml：test ‖ lint → build → typecheck
│                    ├─ pr-title.yml、version-guard.yml：PR 標題、版本號只在發版時改
│                    ├─ db-migrate.yml：套用 migration ──Session pooler 5432──▶ Supabase
│                    ├─ cron.yml：手動執行排程（Run workflow）──▶ Vercel
│                    └─ 自動部署 ──▶ Vercel（函式在 hnd1 東京）
│                                     ├─ Vercel Cron：每個 UTC 小時呼叫 /api/cron/hourly，跑那個小時的排程
│                                     └─ DATABASE_URL ──Transaction pooler 6543──▶ Supabase（東京）
└─ npm run account（建站長帳號，依提示貼上連線字串）──Session pooler 5432──▶ Supabase
```

- 網站、資料庫與排程都在雲端執行，部署之後電腦不用開著。
- 密鑰只放在 Vercel 的環境變數與 GitHub Actions Secrets，在網頁上設定，電腦上不保存（見 [密鑰管理](secrets.md)）。

## 事前準備

- Supabase、Vercel 與 GitHub 帳號，三個都要開兩步驟驗證：密鑰的正本放在 Vercel 與 GitHub，資料在 Supabase（步驟見 [防機器人與被攻擊時](#防機器人與被攻擊時)）。
- 電腦上要有 Node.js 24.2 以上，並 clone 這個 repo、執行 `npm install`：產生亂數密鑰與建帳號時會用到。macOS、Linux、Windows 都可以。
- 要用 Twitch 模組的話，還要一個 Twitch 應用程式（見 [模組設定與使用](modules.md#twitch)）。

## 1. Supabase：建專案、取得兩個連線字串

1. 到 [supabase.com](https://supabase.com) 建專案，Region 選 Tokyo（Northeast Asia），記下資料庫密碼。
2. 在專案頁上方按 **Connect**，複製下面兩個連線字串並填入密碼。密碼裡的 `@`、`#`、`?` 等字元要做百分比編碼。不用加 `sslmode`：連 Supabase 一律加密並驗證憑證（見〈[資料庫連線的加密](#資料庫連線的加密)〉）。

| 連線字串 | 用途 | 填到 |
|---|---|---|
| **Transaction pooler**（port 6543） | Vercel 上的網站用。serverless 會開很多短連線 | Vercel 的 `DATABASE_URL` |
| **Session pooler**（port 5432） | GitHub Actions 跑 migration、在電腦上執行 `npm run account` 時用。GitHub 的機器只有 IPv4，連不到 IPv6 的 Direct connection | GitHub Secrets 的 `MIGRATION_DATABASE_URL`；`npm run account` 提示時貼上 |

3. 建議關掉 Supabase 的 Data API：網站用不到它（步驟見 [Supabase 的 Data API 建議關閉](#supabase-的-data-api-建議關閉)）。

## 2. Vercel：匯入 repo、填環境變數

1. 程式碼要放在自己的 GitHub repo。目前的 repo 是 [GaeunHome/AllHub-Project](https://github.com/GaeunHome/AllHub-Project)；要另外部署一份時先 fork，之後才拉得到新版（見〈[自架的人怎麼升級](#自架的人怎麼升級)〉）。
2. 在電腦上產生亂數密鑰（指令見 [密鑰管理 › 產生亂數密鑰](secrets.md#產生亂數密鑰)），會印出五行 `名稱=值`。
3. 到 [vercel.com](https://vercel.com) → Add New → Project → Import 這個 repo。
   - Project Name 填 `allhub-project`，其他保持預設。
   - 展開 **Environment Variables**，把下面這段換成實際的值後整段貼上（每行一個）。上一步印出的五行可以直接貼進去。

     ```text
     DATABASE_URL=postgresql://…（Transaction pooler，6543）
     SESSION_SECRET=…
     ENCRYPTION_KEY=…
     CRON_SECRET=…
     TWITCH_EVENTSUB_SECRET=…
     YOUTUBE_WEBSUB_SECRET=…
     PUBLIC_BASE_URL=https://allhub-project.vercel.app
     TWITCH_CLIENT_ID=…
     TWITCH_CLIENT_SECRET=…
     ```

   - `PUBLIC_BASE_URL` 先填 `https://<Project Name>.vercel.app`。名稱已經被別人用走時網址會不一樣，步驟 4 再確認。
   - 每個值是什麼、常見的錯誤，見 [密鑰管理](secrets.md)。
   - 按 Deploy。
4. 部署完到專案 → **Settings** → **Environment Variables** 檢查：每個變數的 Environments 只勾 **Production**，`ENCRYPTION_KEY` 不要勾 Sensitive（原因見 [密鑰管理 › 填到 Vercel](secrets.md#填到-vercel)）。
5. 函式區域（`hnd1` 東京）與排程（每個 UTC 小時一條，共 24 條；每個排程在哪個小時跑寫在各模組的 `info.ts`）都寫在 `vercel.json` 裡，不用到後台設定。順便到 **Settings** → **Functions** 確認 **Fluid Compute** 是開著的（新專案預設開啟）：排程沒有設 `maxDuration`，同一個小時的排程靠它的預設 300 秒一起跑完。
6. **Settings** → **Deployment Protection** 維持預設的 Vercel Authentication（Standard Protection），這樣每次部署的專屬網址都要先登入 Vercel 才看得到（原因見 [Deployment Protection 要保持開啟](#deployment-protection-要保持開啟)）。
7. **Settings** → **Git** 的 **Git Fork Protection** 維持開啟（預設）：別人從 fork 開的 PR 要你在 Vercel 核准才會建 Preview，不會在你的帳號下自動建置陌生的程式。

## 3. GitHub Secrets：填三個

到 GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**：

- `MIGRATION_DATABASE_URL`：Session pooler（5432）的連線字串。
- `CRON_SECRET`：跟 Vercel 的 `CRON_SECRET` 一樣。
- `HUB_URL`：網站網址，跟 `PUBLIC_BASE_URL` 一樣，結尾不要 `/`。

後兩個只在 Actions 頁面手動執行排程（cron workflow）時用；平常的排程由 Vercel Cron 呼叫。

## 4. 重新部署

1. 在 Vercel 的專案頁確認網站的實際網址。跟 `PUBLIC_BASE_URL`、`HUB_URL` 不一樣的話，兩邊都改成實際網址。
2. 到 Vercel → Deployments → 最新的部署 → **Redeploy**。環境變數改過之後，都要重新部署才會生效。

## 5. 建資料表

用 fork 部署的，先到 fork 的 **Actions** 頁按啟用 workflow（GitHub 對 fork 預設不跑，之後的 migration 也靠它自動套用）。

到 GitHub repo → Actions → **db-migrate** → Run workflow，分支選 main。裝了 GitHub CLI（`gh`）的話，也可以用指令：

```bash
gh workflow run db-migrate.yml --ref main
```

- 確認 **migrate** 這個 job 真的有跑。GitHub Secrets 沒有 `MIGRATION_DATABASE_URL` 時，workflow 只會提示「尚未設定 MIGRATION_DATABASE_URL，略過 migration」，但仍然顯示成功。
- 之後只要 `src/core/db/migrations/` 有變動，PR 合併到 main 時就會自動執行。

## 6. 建帳號、登入

**一定要等 db-migrate 跑完再建帳號**，資料表還沒建好時指令會失敗，並提示先套用 migration。

在電腦上的 repo 資料夾執行 `npm run account create`，依提示貼上連線字串：

```bash
npm run account create
```

- **連線字串**：貼 Supabase 的 Session pooler（5432）連線字串，輸入時不會顯示。
- **確認主機**：指令會先印出連到哪個主機，確認是 Supabase 再輸入帳號與密碼。
- **不要寫在指令前面**：不建議用 `DATABASE_URL=… npm run account create` 操作正式資料庫。連線字串含資料庫密碼，寫在指令裡會留在 shell 的歷史紀錄（例如 macOS 的 `~/.zsh_history`、Windows PowerShell 的 PSReadLine 歷史檔）。
- **第一個帳號就是站長**：只有站長看得到「管理」頁，可以邀請別人（見 [邀請成員](#邀請成員)）。之後再用這個指令建立的帳號都是一般成員。
- 建好後到網站登入。

## 自架的人怎麼升級

fork 這個 repo 部署的，照版本標籤升級：

1. 第一次：到自己 fork 的 **Actions** 頁按啟用 workflow。GitHub 對 fork 預設不跑 workflow，沒啟用的話 db-migrate 不會自動套用 migration。
2. 收到新版通知：repo 右上角 **Watch** → **Custom** → 勾 **Releases**。
3. 升級前看 [更新紀錄](../CHANGELOG.md) 與〈[之後的部署](#之後的部署)〉每一版要注意的事，確認能不能直接跳到最新版。
4. 在電腦上把新版的標籤合併進自己的 main，再推上去：

   ```bash
   git remote add upstream https://github.com/GaeunHome/AllHub-Project.git   # 第一次才要
   git fetch upstream --tags
   git switch main
   git merge v1.4.0
   git push origin main
   ```

5. Vercel 會自動部署，有 migration 時 db-migrate 同時套用。到 Actions 確認 db-migrate 跑完，再打開網站看一次。

- 不要按 GitHub 的 **Sync fork**：它拉的是 main 的最新狀態，會拿到已經合併、還沒發版的改動。剛 fork 時拿到的 main 也可能比最新版多幾個這樣的改動，照常可以用，之後照標籤升級。
- 自己改過程式的話，合併標籤時可能有衝突要自己解決；改得越少越好升級。
- 只有最新版會修漏洞（見 [SECURITY.md](../.github/SECURITY.md)）。

## 之後的部署

- 改動都走 PR（流程見 [參與 AllHub](../.github/CONTRIBUTING.md)），合併到 main 就會自動部署。`ci.yml` 在 PR 與 main 上都會跑測試、lint、建置與型別檢查，`pr-title.yml` 檢查 PR 標題，`version-guard.yml` 確認只有站長發版的 PR 改版本號與 CHANGELOG。
- 合併到 main 時，Vercel 部署與 db-migrate 是同時進行的。所以 migration 要跟線上還在跑的舊程式相容：一律先擴充（新欄位可為 null 或有預設值、新表直接加，不刪也不改舊欄位），等舊程式不再上線之後的版本才收斂（刪舊欄位、改成 NOT NULL）。唯一的例外是 v0.1.8（直接刪了舊欄位，說明在 `v0.1.8` 標籤的 `docs/deploy.md`）。
- PR 的 Preview 部署沒有環境變數（密鑰只設在 Production），只用來確認能建置。
- 一般的部署不會讓登入失效。只有換 `SESSION_SECRET`、改密碼或重建資料庫才會。
- 部署後伺服器的快取會清空，交通的車站清單要重新向 TDX 讀。部署完打開交通頁，把高鐵、台鐵、捷運各點一次（捷運要讀三個系統，比較久），之後的人就不用等。
- 每一版改了什麼見 [更新紀錄](../CHANGELOG.md)；下面是升級時要注意的事。
- **同一個 major 版裡可以直接升到最新**：`src/core/db/migrations/` 留基準檔 `0000_baseline`（之前的 migration 合併成的）與這個 major 版累積的 migration，開新的 major 版時才併進基準檔。基準檔的時間戳記等於正式資料庫最後套用的那一個，db-migrate 會略過它，只套新的。v3 從 v3.0.0 起算（v2 的 migration 在 v3.0.0 併進基準檔，#106），v2 是 v2.0.0 到 v2.6.0（v1 的 migration 在 v2.0.0 併進基準檔，#43），v1 是 v1.3.0 到 v1.7.0。已經在起點版本裡的 migration 不影響直接跳版，可以提早併：v1.3.0 的 `0001_user_last_seen` 在下一版併進基準檔，v1.3.0 以後的資料庫都套用過它，升級時 db-migrate 會跑但不套用任何東西。所以：
  - 跨 major 版時，先升到上一個 major 的最後一版：v1.x 先升到 v1.7.0，再升 v2；v2.x 先升到 v2.6.0，再升 v3。
  - v1.3.0 以前每一版都併進基準檔，更舊的版本要一版一版升到 v1.3.0：部署每一版的標籤（例如 `v1.2.0`），等 db-migrate 跑完再升下一版；舊版各自的升級說明在那個標籤的 `docs/deploy.md`。
  - 一次跨好幾版時，下面中間每一版的說明都要看，有要手動做的照順序做；部署完成前的一兩分鐘，舊程式可能讀不到後面版本收斂掉的欄位，避開排程的時段（台北 0 點到 7 點）、不要正在用網站。
- **從 v2.6.0 升級到 v3.0.0**：推送前不用另外設定，環境變數沒變。v2.x 要先升到 v2.6.0：v2 的 migration 併進了基準檔，更早的版本直接升上來時 db-migrate 會在第一張已經存在的表失敗並整批退回（資料不變），先部署 `v2.6.0` 標籤、等 db-migrate 跑完再升。
  - db-migrate 套用 `0001_savings_regular_prepay`（一開始設 `lock_timeout = 5s`）：`savings_transactions` 加可以是 null 的 `refund_of_id`（外鍵連到同一張表、刪掉買進時一起刪）與它的索引，交割日的 check 換成較寬的（同一個 migration 裡先刪再加），定期定額的規則遇假日改成順延。部署空窗期還在線上的 v2.6.0 照常寫入。
  - 排程：`vercel.json` 換成 24 條 `/api/cron/hourly`（每個 UTC 小時一條），部署後 Vercel 自動換掉原本的 65 條，不用到網頁上改；每個排程照各模組 `info.ts` 的時段在那個小時跑，手動跑一個照舊用 `/api/cron/<排程>`。
  - 部署後確認：
    - 到 Actions 確認 db-migrate 成功；
    - Vercel 專案的 Settings → Cron Jobs 只剩 `/api/cron/hourly`；
    - 過一個整點後，系統狀態頁那個小時的排程都有新的紀錄（例如每小時的開拓力與天氣警特報）；
    - 理財確認定期定額時有成交價一格，扣款日是成交日的前一個營業日。
  - 要退回 v2.6.0 時可以用 Instant Rollback：排程照那次部署的 `vercel.json` 回到原本的 65 條；舊程式不讀 `refund_of_id`，定期定額的退款在舊程式的紀錄頁是一筆普通的轉帳（不能修改、可以刪除），扣款日早於成交日的買進在舊程式修改時要把扣款日改成不早於成交日。
- **從 v2.5.0 升級到 v2.6.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 資產走勢改成近 90 天：升級前排程只留了 60 天的投資市值，多出來的那 30 天先照成本畫（標「照成本」），一個月後就都是排程記下的市值。
  - 部署後確認：
    - 理財總覽的資產走勢畫到 90 天前，手機上可以左右滑；
    - 理財的紀錄頁是表格、每月固定是一張總表，投資頁有持股配置與每月回顧；
    - 天氣頁是地圖，點別的縣市時畫面不會跳回最上面。
  - 要退回 v2.5.0 時可以用 Instant Rollback：舊程式的 `savings:trend` 會把投資市值清回 60 天，再升回來時那 30 天又會先照成本畫。
- **從 v2.4.1 升級到 v2.5.0**：推送前不用另外設定，環境變數與排程都沒變；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - db-migrate 套用 `0001_savings_settle_date`（一開始設 `lock_timeout = 5s`）：`savings_transactions` 加一個可以是 null 的 `settle_date` 與一條 check（只有買賣有交割日、不早於成交日）。舊紀錄是 null，照原本的日期算；部署空窗期還在線上的 v2.4.1 照常寫入（沒有交割日，當天就扣）。
  - 部署後確認：
    - 到 Actions 確認 db-migrate 成功；
    - 投資頁買進一筆，視窗的扣款日是成交後第 2 個營業日；送出後帳戶頁那個存款帳戶的餘額還沒扣，下面寫「M/D 扣款 $X」，到了那天才扣。
  - 要退回 v2.4.1 時可以用 Instant Rollback：舊程式不讀交割日，還沒交割的買賣會當天就扣，再升回來就照常；退回期間把買賣紀錄的日期改到它的交割日之後會被資料庫的 check 擋下（舊程式只說儲存失敗）。
- **從 v2.4.0 升級到 v2.4.1**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 部署後確認：
    - 韓文學習開始一份 TOPIK I 模擬考，作答中換到學習首頁、過一兩分鐘再按上一頁，剩下的時間接著離開前的走，沒有被交卷；
    - 用手機打開寫作的題型練習，原稿紙預覽一開始收起來，點那一列打得開；
    - 旅程頁點同行的人那張卡片的空白處也會打開。
  - 要退回 v2.4.0 時可以用 Instant Rollback（沒有新的表或欄位）。
- **從 v2.3.2 升級到 v2.4.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 寫作的頁面在 `/korean/writing` 底下，跟韓文學習的其他頁一樣要登入、要能用韓文學習，不用改 `proxy.ts`。寫的文章只存在使用者的瀏覽器，資料庫只多存自評與字數（放在原本的 `korean_progress`）。
  - 部署後確認：
    - 韓文學習的單字庫頁有高級 C 那一列；
    - 打開寫作，選一題題型練習寫幾個字，原稿紙預覽跟著排；交卷後自評，回到寫作首頁看得到這一題的紀錄；
    - 模擬寫作開始後倒數照常走。
  - 要退回 v2.3.2 時可以用 Instant Rollback（沒有新的表或欄位）：C 級的單字卡與寫作的自評留在資料庫，v2.3.2 不認得、不顯示，再升回來就照常。
- **從 v2.3.1 升級到 v2.3.2**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 開拓力提醒寫的狀態（`last_stamina_alert_at`）不再讓 `starrail:accounts` 失效；cookie 失效、換新的 cookie 與重新加密照舊會。
  - 部署後確認：
    - 打開星穹鐵道頁，帳號、即時便箋與角色照常顯示；
    - 開了開拓力提醒的帳號，快滿時照常收到通知（系統狀態頁的 `starrail:stamina` 是正常的）。
  - 要退回 v2.3.1 時可以用 Instant Rollback（沒有新的表或欄位）。
- **從 v2.3.0 升級到 v2.3.1**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - `youtube:renew` 一次最多跑 2 分鐘，沒輪到的頻道隔天再續（租約剩不到 2 天就續，晚一天不會過期），系統狀態的摘要會寫「N 個超過時間，明天再試」。
  - 部署後確認：
    - 用手機打開交通頁的高鐵，起站、迄站上下排、交換鈕在右邊，選好兩站按交換會對調；日期欄看得到完整的日期；
    - 理財的帳戶頁，⋮ 的上移、下移換得過去，重新整理後順序還在；
    - 韓文學習考一份迷你模擬考，倒數照常走，交卷後換到成績頁。
  - 要退回 v2.3.0 時可以用 Instant Rollback（沒有新的表或欄位）。
- **從 v2.2.0 升級到 v2.3.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 新的兩條 API `/api/korean/lookup`、`/api/korean/cards`（YouTube 觀看頁的查單字用）跟其他 API 一樣要登入、要能用韓文學習，不用改 `proxy.ts`。
  - 部署後確認：
    - 韓文學習的課程地圖有八段，打開第七段的一課看得到說明與練習；學習首頁「單字庫」的「看全部」打得開，標一個字「已經會了」重新整理後還在；
    - YouTube 打開一支有韓文字幕的影片，按「查單字」影片會暫停、列出這一句的詞，點一個詞看得到意思；
    - TOPIK I 練習的首頁有完整模擬考第 2 回；
    - 理財的投資頁，持股的 ⋮ 有「股票分割」。
  - 要退回 v2.2.0 時可以用 Instant Rollback（沒有新的表或欄位）：文法 3 級的進度與文法卡、第 2 回模擬考的成績留在資料庫，v2.2.0 不認得、不顯示，再升回來就照常；標了「已經會了」的字照樣不排進複習。
- **從 v2.1.1 升級到 v2.2.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 文法複習的卡跟單字卡放在同一張表（`korean_cards`，id 是 `g:` 開頭），不用搬資料：這一版以前就及格的文法課，升級後照每天最多 5 課慢慢排進來。
  - 部署後確認：
    - 打開韓文學習，有及格過的文法課時，今日複習下面有「文法複習 N 課」；按「複習文法」考完，回到學習首頁那一列就不見了；
    - 單字的「要複習」張數跟升級前一樣，不會把文法課算進去；
    - 理財的紀錄頁，帳戶選單照存款、投資、信用卡分組。
  - 要退回 v2.1.1 時可以用 Instant Rollback（沒有新的表或欄位）：已經建立的文法卡 v2.1.1 不認得，學習首頁的「要複習」與「學過幾張」會把它們算進去（複習頁不會出現），再升回來就正常。
- **從 v2.1.0 升級到 v2.1.1**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 起可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 手機與平板（觸控裝置）上的導覽列、理財橫幅的小格與按鈕、天氣的城市膠囊不再模糊，電腦照舊；伺服器的 log 多了 `[db]` 開頭的資料庫耗時。
  - 部署後確認：
    - 用手機打開理財總覽與天氣頁，捲動時導覽列是不透明的、底下的字不會透出來，橫幅的小格、按鈕與城市膠囊看得清楚；
    - 拖曳交通的常用路線或旅遊看板的項目，重新整理後順序還在；
    - Vercel 的專案 → **Logs** 搜尋 `[db]`，看得到「建立連線」與每 200 個查詢一行的摘要（怎麼看見下面的〈網站覺得慢時看資料庫的耗時〉）。
  - 要退回 v2.1.0 時可以用 Instant Rollback（沒有新的表或欄位）。
- **從 v2.0.0 升級到 v2.1.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v2.0.0 可以直接升上來（v1.x 先看上面「同一個 major 版」那一段）。
  - 韓文學習多了文法 2 級、單字中級 B 與 TOPIK I 練習；TOPIK 的成績寫進 v1.6.0 建好的 `korean_progress`，同步照舊走 `/api/korean/sync`。
  - 部署後確認：
    - 韓文學習的課程地圖有文法 2 級兩段，單字庫卡片有初級 A 與中級 B 兩列；
    - TOPIK 練習頁打得開，練一輪題型練習、考一份迷你模擬考交卷後換到成績頁，重新整理後成績還在。
  - 要退回 v2.0.0 時可以用 Instant Rollback（沒有新的表或欄位）：TOPIK 的成績留在資料庫，v2.0.0 不顯示；學過的中級 B 單字 v2.0.0 不認得，不會出現在複習頁（到期的張數可能多算），再升回來就接著複習。
- **從 v1.7.0 升級到 v2.0.0**：推送前不用另外設定，環境變數與排程都沒變；資料表也沒變。
  - 沒有新的 migration：v1 的 `0001_savings_auto_recurring`、`0002_drop_dividend_notices`、`0003_korean` 併進基準檔，基準檔的時間戳記等於 `0003_korean` 的。升級時 db-migrate 會跑（`src/core/db/migrations/` 有變動），但不套用任何東西；第一次部署的新資料庫一次建好。比對的方法與結果在 #43。
  - **v1.7.0 以前的先升到 v1.7.0**：部署 `v1.7.0` 標籤、確認 db-migrate 成功，再升 v2.0.0。v1.6.0 已經套用過所有 v1 的 migration，從 v1.6.0 直接升也可以。
  - v1.5.0 以前直接跳過來時，db-migrate 會重跑基準檔，在第一個 `CREATE TABLE` 失敗並整批退回，資料庫不變；但新程式已經上線、韓文學習的表還沒有。這時部署 `v1.7.0` 標籤、手動跑 db-migrate（補套還沒套的 v1 migration），再升回 v2.0.0。
  - 韓文學習多了跟讀；安全標頭的麥克風改成只開給自己的網域（`microphone=(self)`），第一次錄音時瀏覽器才會問。
  - 部署後確認：
    - Actions 的 db-migrate 成功；
    - `curl -sI https://<網站網址>/login` 的 `permissions-policy` 有 `microphone=(self)`；
    - 韓文學習首頁有「今天的跟讀」，打開跟讀頁按錄音時瀏覽器會問麥克風權限（可以拒絕，不影響聽示範）。
  - 要退回 v1.7.0 時可以用 Instant Rollback：資料表跟 v1.7.0 完全一樣；之後就算用 v1.7.0 的資料夾重跑 db-migrate，正式資料庫最後一筆就是 `0003_korean`，也不會套用任何東西。跟讀的進度留在資料庫，v1.7.0 不顯示。
- **從 v1.6.0 升級到 v1.7.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v1.3.0 以後可以直接升上來（跨過 v1.6.0 的，先看下面 v1.6.0 那一段）。
  - 韓文學習多了字母表、字母與發音規則的課、文法 1 級；課的進度寫進 v1.6.0 建好的 `korean_progress`，同步照舊走 `/api/korean/sync`。
  - 部署後確認：韓文學習的課程地圖有字母、發音規則、文法 1 級兩段，文法 2 級寫「之後開放」；上完一課（例如基本母音）後那一課打勾，重新整理後還在；字母表的四個分頁打得開。
  - 要退回 v1.6.0 時可以用 Instant Rollback（沒有新的表或欄位）：課的進度留在資料庫，v1.6.0 不顯示，再升回來就看得到。
- **從 v1.5.0 升級到 v1.6.0**：推送前不用另外設定，環境變數與排程都沒變；v1.3.0 以後可以直接升上來。
  - **連資料庫一律加密並驗證 Supabase 的憑證**：網站、db-migrate 與 `npm run account` 都一樣，連線字串不用改（加過 `?sslmode=require` 的也不用拿掉）。用的不是 Supabase 的，先看〈[資料庫連線的加密](#資料庫連線的加密)〉確認連得上。
  - db-migrate 套用 `0003_korean`（一開始設 `lock_timeout = 5s`）：只新增韓文學習的四張表，不動既有的資料，部署空窗期還在線上的 v1.5.0 不受影響。合併後所有成員的導覽列都看得到「韓文學習」，不想開放的人在管理頁的面板關掉。
  - `/_next/image` 一律回 400：網站沒有用到圖片轉換，關掉之後別人也不能拿這個網站的額度轉圖。
  - 部署後確認：
    - 打開網站點幾個頁面、到 Actions 確認 db-migrate 成功，再到 Supabase 打開強制加密（步驟見〈[資料庫連線的加密](#資料庫連線的加密)〉），打開後再點幾個頁面、手動跑一次 db-migrate（分支選 main）。
    - 韓文學習複習幾張後，換一台裝置登入看到一樣的進度。
    - `curl -s -o /dev/null -w '%{http_code}' 'https://<網站網址>/_next/image?url=%2Ficons%2Fapp%2F192.png&w=64&q=75'` 回 400。
    - 理財是藍綠配色，每月固定頁是分區清單。
  - 要退回 v1.5.0 時可以用 Instant Rollback（新的表舊程式用不到），但**打開 Supabase 的強制加密之後不行**：v1.5.0 連資料庫不加密，會被拒絕連線，整個網站讀不到資料。真的要退回時先關掉強制加密（連線字串本來就有 `?sslmode=require` 的不受影響）。
- **從 v1.4.0 升級到 v1.5.0**：推送前不用另外設定，環境變數與排程都沒變；v1.3.0 以後可以直接升上來。
  - db-migrate 套用 `0002_drop_dividend_notices`（一開始設 `lock_timeout = 5s`）：刪掉 `savings_dividend_notices` 與系統狀態表裡 `savings:dividends` 的排程與服務那兩列。v1.4.0 起沒有程式讀寫這張表，部署空窗期還在線上的 v1.4.0 不受影響；從 v1.3.x 直接升上來的，部署完成前的一兩分鐘還在線上的 v1.3.x 除權息排程（台北 8 點那個小時）會失敗，避開那個小時就好。
  - 登入、註冊與重設密碼頁的照片在 `public/auth-photos/`，不用登入就讀得到（`proxy.ts` 只放行這個資料夾，其他圖照舊要登入）；Service Worker 的離線頁快取換了名稱，瀏覽器下次打開網站時自動換新。
  - 部署後確認：
    - 用無痕視窗打開登入頁看得到照片（深色模式是夜景）；`curl -sI https://<網站網址>/auth-photos/taipei-dusk-wide.webp` 回 200，`curl -sI https://<網站網址>/images/scenes/banner-account.svg` 照舊導回登入頁（307）。
    - 管理頁最上面四格的數字跟系統狀態頁一致，點一個人打開他的面板。
    - 理財總覽的照片橫幅與四格數字；每月固定頁每張卡片上有啟用開關。
  - 要退回 v1.4.0 時可以用 Instant Rollback（刪掉的表 v1.4.0 不用）；不要退回 v1.3.x（見〈回滾與部署保護〉）。
- **從 v1.3.0 升級到 v1.4.0**：推送前不用另外設定，環境變數沒變；v1.3.0 可以直接升上來。
  - db-migrate 套用 `0001_savings_auto_recurring`（`0001_user_last_seen` 已經併進基準檔，基準檔的時間戳記等於它；一開始設 `lock_timeout = 5s`）：要確認的一般固定收支改成自動記，游標推到今天以前最後一個到期的期別，逾期沒處理的當成略過；薪水與定期定額不變。部署空窗期還在線上的 v1.3.0 照常運作（它本來就認得自動記）。
  - 排程少了 `savings:dividends`（`vercel.json` 已經拿掉，部署後 Vercel 自動更新，共 65 條）；`savings_dividend_notices` 這一版不讀寫，下一版刪表。
  - Service Worker 改成登入後每一頁都註冊（不要求通知權限），快取裡只有離線頁；瀏覽器下次打開網站時自動換新。
  - 部署後確認：
    - `curl -sI https://<網站網址>/login` 看得到 `x-frame-options: DENY`、`content-security-policy: frame-ancestors 'none'; …` 與 `permissions-policy`。
    - 系統狀態頁的排程沒有黃色或紅色。
    - 管理頁替一位成員產生重設密碼連結，用無痕視窗打開看得到設新密碼的表單（不用送出，1 小時後自己失效）。
    - 理財的每月固定頁，一般固定收支的卡片上沒有確認與略過；投資頁沒有除權息的卡片。
    - 手機上點輸入框不會放大，記一筆時鍵盤不擋住儲存；加到主畫面後開飛航模式重新打開，看到離線頁。
  - 要退回 v1.3.0 時可以用 Instant Rollback：資料表沒有刪，v1.3.0 也認得自動記的規則。只是升級後補記在開始記帳日以前的紀錄，退回後會被 v1.3.0 算進餘額，那幾個帳戶的餘額會不一樣，再升回 v1.4.0 就恢復。
- **從 v1.2.0 升級到 v1.3.0**：推送前不用另外設定，環境變數與排程都沒變。migration `0001_user_last_seen` 只在使用者表加一個可以是空的欄位（最後上線），舊程式照常；部署完成前的一兩分鐘新程式可能先上線，登入檢查與改密碼不會因為欄位還沒加而失敗，但這段時間用邀請連結註冊會失敗，稍後再試就好。部署後確認：管理頁的使用者清單有「最後上線」（升級前沒有紀錄，之後有人打開網站才會寫）；旅遊分帳記外幣時會自動帶入匯率（第一次向 exchange-api 讀真的資料）；星穹鐵道的角色詳情有遺器的等級；帳號名牌、終局戰績三種模式的最深一層（末日幻影的首領圖與增益是第一次讀真的資料，讀不到時只少圖、不影響其他）與活動日曆的版面。要退回 v1.2.0 時可以用 Instant Rollback（多的欄位舊程式用不到）。
- **從 v1.1.0 升級到 v1.2.0**：一般的升級，推送前不用另外設定，環境變數與排程都沒變，沒有 migration。到期或撤銷超過 30 天的邀請由每天的 `notifications:cleanup` 刪掉（第一次跑會把以前失效的一起清掉，已經註冊的帳號不受影響），系統狀態頁的名稱改叫「清理舊通知、公告與邀請」。部署後到星穹鐵道看活動日曆的卡池（同池的五星都有圖）與終局戰績的隊伍，再用「新增帳號或更新 cookie」的「帳號密碼登入」重新連結一次自己的帳號：這是第一次對真的 HoYoverse 登入，確認圖形驗證或 email 驗證碼過得去、連結後每一區都讀得到（登不進去時改用貼上 cookie，不影響其他功能，log 會記 retcode）；到理財看總覽的信用卡未繳只算帳單。要退回 v1.1.0 時可以用 Instant Rollback。
- **從 v1.0.0 升級到 v1.1.0**：一般的升級，推送前不用另外設定，環境變數與排程都沒變。沒有新的 migration：`0001_account_start_date` 併進基準檔，基準檔的時間戳記等於它，db-migrate 會跑但不套用任何東西。結束超過 30 天的公告由每天的 `notifications:cleanup` 刪掉（第一次跑會把以前結束的一起清掉）。部署後打開理財，淺色與深色各看一次（人像選單切換外觀），在總覽的「我要… → 信用卡」刷一筆、確認帳戶頁那張卡寫出「未出帳」再刪掉；有維護公告時點進去看時間軸。要退回 v1.0.0 時可以用 Instant Rollback。
- **從 v0.2.14 升級到 v1.0.0**：一般的升級，推送前不用另外設定，環境變數與排程都沒變。
  - db-migrate 套用 `0001_account_start_date`（一開始設 `lock_timeout = 5s`）：`savings_accounts` 加上可以是 null 的 `start_date`，不回填，null 照舊當成建立那天。部署空窗期還在線上的 v0.2.14 不讀寫這一欄，新增帳戶時留空，也照建立那天算。
  - 部署後到理財的帳戶頁新增一個帳戶，開始記帳日選上個月，確認能記一筆那天的支出，再把它刪掉。有公告時，點首頁的一則確認進得到公告頁，跑馬燈會一直跑。
  - 要退回 v0.2.14 時可以用 Instant Rollback：舊程式不讀這一欄，選過開始記帳日的帳戶會變回從建立那天算，比那天早的紀錄留著、只是修改時要改成之後的日期；再升回 v1.0.0 就恢復。
- **從 v0.2.13 升級到 v0.2.14**：一般的升級，推送前不用另外設定，環境變數與排程都沒變，沒有 migration。修正 v0.2.12 起資料庫連線偶爾卡住（postgres 4 經 Supabase 的 transaction pooler 時管線化的查詢沒有回應）。部署後連續點幾個頁面、登出再登入，確認都不會一直轉圈。不建議退回 v0.2.12 或 v0.2.13，它們都有這個問題；要退的話退到 v0.2.11。
- **從 v0.2.12 升級到 v0.2.13**：一般的升級，推送前不用另外設定，環境變數與排程都沒變。沒有新的 migration：`0001_drop_asset_snapshots` 併進基準檔，基準檔的時間戳記等於它，db-migrate 會跑但不套用任何東西。要退回 v0.2.12 時可以用 Instant Rollback。
- **從 v0.2.11 升級到 v0.2.12**：一般的升級，推送前不用另外設定，排程與環境變數都沒變。
  - db-migrate 套用 `0001_drop_asset_snapshots`（`0001_asset_days_expense_split` 已經併進基準檔，基準檔的時間戳記等於它），一開始設 `lock_timeout = 5s`：刪掉 v0.2.11 起不再讀寫的 `savings_asset_snapshots`（資產走勢改成每天一列，分兩版做的第二版；部署空窗期還在線上的 v0.2.11 不讀寫它，不受影響）。
  - 套件都升到最新版，其中資料庫驅動 postgres 是重寫過的 4.x，網站與 db-migrate（drizzle-kit）都用它。本機用 PGlite 測過登入、讀寫、交易、排程與 migration，正式環境的 Supabase transaction pooler（Supavisor）測不到：部署後打開首頁、理財與天氣頁，記一筆帳，再看系統狀態頁的排程有沒有出錯。
  - db-migrate 失敗時舊表留著，不影響網站；看 Actions 的 log 再處理。
  - 要退回 v0.2.11 時可以用 Instant Rollback：它不讀寫刪掉的表，驅動也是舊版的。
- **從 v0.2.10 升級到 v0.2.11**：一般的升級，推送前不用另外設定，排程與環境變數都沒變。
  - db-migrate 套用 `0001_asset_days_expense_split`（`0001_asset_trend` 已經併進基準檔，基準檔的時間戳記等於它），一開始設 `lock_timeout = 5s`：新增資產走勢的 `savings_asset_days`（每人每天一列）與分帳的 `travel_expense_payers`（都開 RLS），`travel_expenses` 加上可以是 null 的 `spent_on`、`category` 與預設 `even` 的 `split`，`travel_expense_shares` 加上可以是 null 的 `weight`，只擴充、不刪不改。v0.2.10 的 `savings_asset_snapshots` 留著、不再讀寫（部署空窗期還在線上的 v0.2.10 會讀它），下一版刪掉。
  - 部署空窗期還在線上的 v0.2.10 記的帳沒有日期與類別，新版照舊帳顯示（沒有日期、類別算其他），可以再修改補上。
  - 資產走勢改成近 30 天：上線後第一次跑 `savings:trend`（台北 00:45）之前，每一天的投資照成本算，之後每天多一天市值。
  - 部署比 db-migrate 先完成時：總覽的資產走勢讀不到新表，只有那張卡片顯示讀不到、可以重試；旅程頁讀不到分帳的新欄位會顯示錯誤；其他照常，db-migrate 跑完（通常幾十秒）重新整理就好。
  - 要退回 v0.2.10 時可以用 Instant Rollback：它讀寫的舊表還在；退回後好幾個人付、照金額或照比例的帳會被舊程式當成付最多的人付整筆、勾到的人平分，帳會不準，要等再升回來。
- **從 v0.2.9 升級到 v0.2.10**：一般的升級，推送前不用另外設定，環境變數沒變。
  - db-migrate 套用 `0001_asset_trend`（`0001_announcement_pin` 已經併進基準檔，基準檔的時間戳記等於它），一開始設 `lock_timeout = 5s`：只新增資產走勢的 `savings_asset_snapshots`（開 RLS），不動既有的表。
  - 排程多一條 `savings:trend`（每天台北 00:45，`vercel.json` 已經寫好，部署後 Vercel 自動加上，共 66 條）。第一次跑完之前，資產走勢的投資照成本算。
  - 部署比 db-migrate 先完成時：總覽的資產走勢讀不到那張表，只有那張卡片顯示讀不到、可以重試，其他照常；db-migrate 跑完重新整理就好。
  - 部署後確認瀏覽器快取有生效：`curl -sI https://allhub-project.vercel.app/icons/ui/bell.svg | grep -i cache-control` 要看到 `max-age=604800`；登入後在瀏覽器的開發者工具看 `/images/` 的圖，回應要有 `private, max-age=604800`。沒有的話是 Vercel 蓋掉了 proxy 加的標頭，回報再處理。
  - 要退回 v0.2.9 時可以用 Instant Rollback：v0.2.9 不讀這張表，多出來的排程路徑會回 404，不影響其他排程。
- **從 v0.2.8 升級到 v0.2.9**：一般的升級，推送前不用另外設定，排程與環境變數都沒變。
  - db-migrate 套用 `0001_announcement_pin`（`0001_route_order_and_cleanup` 已經併進基準檔，基準檔的時間戳記等於它），一開始設 `lock_timeout = 5s`：`core_announcements.pinned`（站長勾的置頂到跑馬燈，預設 false，以前的公告不置頂），並刪掉 `youtube_settings.id`（使用者要的翻譯設定改用 `user_id` 當主鍵，分兩版做的第二版；v0.2.8 已經不讀寫它，部署空窗期不受影響，identity 的 sequence 跟著刪）。
  - 部署比 db-migrate 先完成時：新程式讀公告會帶 `pinned`，這個欄位還不存在，跑馬燈與首頁的公告欄先不出現（各自藏起來，不影響其他畫面），管理頁的公告區會顯示錯誤，db-migrate 跑完（通常幾十秒）重新整理就好。
  - 要退回 v0.2.8 時可以用 Instant Rollback：v0.2.8 不讀 `pinned`，也不讀寫 `youtube_settings.id`。更舊的版本（v0.2.7 以前）會讀寫 `id` 或 v0.2.8 刪掉的欄位，不能回去。
- **從 v0.2.7 升級到 v0.2.8**：一般的升級，推送前不用另外設定，排程與環境變數都沒變。
  - db-migrate 套用 `0001_route_order_and_cleanup`（`0001_tidy_and_new_tables` 已經併進基準檔），一開始設 `lock_timeout = 5s`：`transit_routes.sort_order`（常用路線的順序，預設 0，舊程式寫的列排在最前面），並刪掉 v0.2.7 已經從 schema 拿掉、程式不再讀寫的欄位：`savings_categories.color`、`savings_accounts.due_day`（連同它們的 check）、`twitch_stream_events.type`、`youtube_settings` 的六個 API Key 與模型欄位（v0.2.7 已經搬到 `youtube_ai_keys`）、`youtube_translations.batches`、`next_batch`。線上的 v0.2.7 不讀寫這些欄位，部署空窗期不受影響。
  - 翻譯設定 `youtube_settings` 改用 `user_id` 當主鍵（使用者要的，分兩版做）：同一個交易裡拿掉 `id` 的主鍵、加上 `user_id` 的主鍵，再拿掉多出來的 `youtube_settings_user_id_unique`。`id` 欄留著，還是從 2 開始自動編號的 identity，只是不再是主鍵：線上的 v0.2.7 select 與 insert 都會列出 `id`（insert 寫 default），存設定照 `user_id` 更新（`on conflict ("user_id")`，主鍵就涵蓋），部署空窗期照常讀寫；新程式比 migration 先上線時，舊的表上 `user_id` 本來就是唯一的，也寫得進去。
  - 下一版要做的收斂：刪掉 `youtube_settings.id`（schema 已經沒有它，drizzle 不會產生，要在 migration 手寫 `ALTER TABLE "youtube_settings" DROP COLUMN "id";`，identity 的 sequence 跟著刪），列進 `migrations.integration.test.ts` 的 `ALLOWED_CONVERGENCE`；`src/dev/__tests__/test-db.integration.test.ts` 用它確認序號歸零（從 2 開始），要換成別的表。
  - 部署比 db-migrate 先完成時：新程式讀常用路線會帶 `sort_order`，這個欄位還不存在，交通頁會顯示錯誤，db-migrate 跑完（通常幾十秒）重新整理就好；其他頁面不受影響。所以推送後先確認 db-migrate 成功。
  - 要退回 v0.2.7 時可以用 Instant Rollback：刪掉的欄位 v0.2.7 也不讀，新的排序欄位舊程式不認得，常用路線會照加入的順序排；翻譯設定的 `id` 欄還在，v0.2.7 照常讀寫。下一版刪掉 `id` 之後就不能回到 v0.2.7。更舊的版本（v0.2.6 以前）會讀這些欄位，不能回去。
- **從 v0.2.6 升級到 v0.2.7**：一般的升級，推送前不用另外設定，排程沒變。
  - db-migrate 套用一個 migration `0001_tidy_and_new_tables`，一開始設 `lock_timeout = 5s`：新表 `core_announcements`、`core_push_subscriptions`、`core_push_mutes`、`travel_expenses`、`travel_expense_shares`、`travel_settlements`、`youtube_ai_keys`，`reminders_items.repeat`、`savings_recurring.subscription` 都有預設值。原本的 AI API Key 與模型由 migration 複製到 `youtube_ai_keys`，舊欄位留著。程式拿掉的欄位改成可以是空的，舊程式與新表並存時兩邊都寫得進去。
  - 手機通知是選用的：要用時產生一組金鑰貼到 Vercel 再 Redeploy（見 [密鑰管理 › 手機通知的金鑰](secrets.md#手機通知的金鑰)），沒設定時通知頁不顯示，其他功能照常。
  - 部署會清掉快取，第一次打開交通頁要重讀車站，每分鐘的次數用完時會等到下一分鐘，查詢表單先出來，常用路線的卡片可能晚幾十秒。捷運路網從每個系統兩次減成一次。
  - 一張信用卡還沒有帳單時，截止日的預設不再看舊的 `due_day`，改成結帳後 15 天，填的時候照帳單改。
  - 要退回 v0.2.6 時可以用 Instant Rollback，但升級後才存的 AI API Key、分帳、公告、手機通知舊程式都看不到，重複的提醒會被舊排程當成一次性的，日期過了就刪掉，所以出問題時優先往前修。
- **從 v0.2.5 升級到 v0.2.6**：一般的升級，推送前不用另外設定，環境變數與排程都沒變。沒有新的 migration：`0001_place_order` 併進基準檔，基準檔的時間戳記等於它，db-migrate 會跑但不套用任何東西。交通多讀三種 TDX 介面：高鐵與台鐵的票價、捷運的票價（有人查詢時才讀，每段路一天一次）、捷運的行車時間（每個系統一天一次），都讀不到時只是不寫，班次照列。要退回 v0.2.5 時可以用 Instant Rollback。
- **從 v0.2.4 升級到 v0.2.5**：一般的升級，推送前不用另外設定，環境變數與排程都沒變。db-migrate 套用一個 migration `0001_place_order`，一開始設 `lock_timeout = 5s`：`weather_places` 多一個 `sort_order`（有預設值），並刪掉 v0.2.4 起就沒有程式讀寫的 `starrail_warps`。以前存的捷運路線照常能用：常用路線的表沒有改，卡片與校正照路線自己的系統。捷運頁多讀環狀線與機場捷運的車站與路線（每個系統各兩次，一天一次，大家共用）。部署比 migration 先完成時，天氣頁讀城市排序那一兩分鐘會出錯，其他照常。要退回 v0.2.4 時可以用 Instant Rollback：舊程式不讀新欄位，也不讀被刪掉的表。
- **從 v0.2.3 升級到 v0.2.4**：一般的升級，推送前不用另外設定。沒有新的 migration，環境變數沒變。少一個排程 `starrail:warps`（共 65 條），`starrail_warps` 表留著沒有程式讀寫，下一版刪掉。常用路線的表沒有改：高鐵與台鐵的車次放在原本的 `line` 欄位，以前存的路線照舊列整段路。要退回 v0.2.3 時可以用 Instant Rollback。
- **從 v0.2.2 升級到 v0.2.3**：一般的升級，推送前不用另外設定。沒有新的 migration（`0001_transit_weather_status` 已經併進基準檔，db-migrate 會跑但不套用任何東西），排程與環境變數都沒變。捷運多讀一個 TDX 介面（路線，每個系統一天一次）。部署當下開著天氣頁新增城市視窗的人送出時會看到「請選擇城市」，重新整理就好。要退回 v0.2.2 時可以用 Instant Rollback。
- **從 v0.2.1 升級到 v0.2.2**：一般的升級，新增五張表，刪掉兩個舊欄位。
  - **環境變數**（選填）：交通頁要 `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET`（見 [密鑰管理 › 交通的金鑰](secrets.md#交通的金鑰)）。先貼到 Vercel 再推送，部署時就會帶上；推送後才貼要重新部署。沒貼時交通頁只有說明，其他功能不受影響。
  - **db-migrate 套用 `0001_transit_weather_status`**（`0001_avatar_warps` 已經併進基準檔），一開始設 `lock_timeout = 5s`：新表 `core_avatar_images`、`core_cron_status`、`core_service_status`、`transit_routes`、`weather_places`，並刪掉 `youtube_videos.zh_captions`、`zh_captions_checked_at`（v0.2.1 已經不讀，線上的舊程式不受影響）。
  - 排程數量不變。交通是新模組，既有的成員預設能用，不想開給某個人就到管理頁的模組權限取消勾選。
  - 部署比 migration 先完成時：排程與網站照常，只有系統狀態頁、交通頁、天氣頁與上傳頭像那一兩分鐘會出錯，狀態寫不進去只記 log。
  - 要退回 v0.2.1 時可以用 Instant Rollback，再往前不行：v0.2.0 的查詢會讀被刪掉的欄位。
- **從 v0.2.0 升級到 v0.2.1**：一般的升級，多一張表與一個欄位，推送前不用另外設定。db-migrate 套用 `0001_avatar_warps`（`core_users.avatar` 可以是空的，新表 `starrail_warps` 放躍遷紀錄，一開始設 `lock_timeout = 5s`）；`0001_audit_log`、`0002_travel` 已經併進基準檔。多一個排程 `starrail:warps`（`vercel.json` 合計 66 條），沒有新的環境變數。部署比 migration 先完成時：登入與各頁照常，都當成沒有選頭像，只有「更換頭像」那一兩分鐘會失敗。中文字幕判斷拿掉了，`youtube_videos.zh_captions`、`zh_captions_checked_at` 這一版只從 schema 拿掉，資料庫裡的欄位留著（舊程式還讀得到），下一版才刪。要退回 v0.2.0 時可以用 Instant Rollback：舊程式不讀這個欄位。
- **從 v0.1.11 升級到 v0.2.0**：一般的升級，新增五張表，推送前不用另外設定。db-migrate 套用 `0002_travel`；多一個排程 `travel:cleanup`（`vercel.json` 合計 65 條）；沒有新的環境變數。旅遊是新模組，既有的成員預設能用，不想開給某個人就到管理頁的模組權限取消勾選。
- **從 v0.1.10 升級**：一般的升級，新增一張表與一個欄位，推送前不用另外設定。
  - **db-migrate 套用 `0001_audit_log`**（上一版的 `0001_module_access` 已經併進基準檔），一開始設 `lock_timeout = 5s`，失敗時到 Actions 重跑一次：新增 `core_audit_logs`（操作紀錄）與 `core_invites.denied_modules`（邀請開放的功能，有預設值），不刪也不改舊欄位。
  - 部署比 migration 先完成時：操作紀錄寫不進去只記 log，不影響使用者的操作；管理頁的邀請清單、建立邀請與操作紀錄頁會出錯，migration 跑完就恢復。
  - 多一個排程 `audit:cleanup`（每天一條，`vercel.json` 合計 64 條），沒有新的環境變數。
- **從 v0.1.9 升級**：一般的升級，新增一張表與一個欄位，推送前不用另外設定。
  - **db-migrate 套用 `0001_module_access`**（上一版的 `0001_dividends_reminders` 已經併進基準檔），一開始設 `lock_timeout = 5s`，失敗時到 Actions 重跑一次：新增 `core_module_denials`（模組權限，只記不能用的）與 `core_users.nickname`（暱稱，可以是空的），不刪也不改舊欄位。
  - 部署比 migration 先完成時：登入檢查照常（暱稱欄位還不存在時當成沒有），但管理頁的模組權限、改暱稱與成員每次讀權限都要用新的表，那一兩分鐘會出錯，migration 跑完就恢復。所以這一版一定要確認 db-migrate 成功（上一版曾經因為 `npm ci` 失敗而沒跑）。
  - 沒有新的排程與環境變數。
  - 要退回 v0.1.9 時可以用 Instant Rollback：舊程式不認得新的表與欄位，留著不影響。
- **從 v0.1.8 升級到 v0.1.9**：一般的升級，新增兩張表與一個欄位，推送前不用另外設定。
  - **db-migrate 套用 `0001_dividends_reminders`**（上一版的 `0001_weather_cleanup` 已經併進基準檔），一開始設 `lock_timeout = 5s`，失敗時到 Actions 重跑一次：
    - 新增 `savings_dividend_notices`（除權息通知寄過哪些：一個人一檔一個除息日一列，過了除息日就刪）。
    - 新增 `reminders_items`（提醒與倒數，日期過了由排程刪掉）。
    - `weather_settings` 多一個 `warning_alert`（警特報通知的開關，預設開），不刪也不改舊欄位。
  - 多一個排程 `savings:dividends`（`vercel.json`，每天台北 08:00 那個小時、開盤前），部署後 Vercel 自動登記：讀證交所與櫃買中心的除權息預告表（OpenAPI，不用授權碼），寄持股的除權息通知。
  - 多一個排程 `reminders:daily`（每天台北 07:00 與 12:00 那個小時，共 2 條）：寄到期的提醒，再刪掉日期過了的項目。
  - 多一個排程 `weather:warnings`（同一個路徑每個 UTC 小時各一條，共 24 條，`vercel.json` 合計 63 條，上限 100 條）：讀全台的天氣警特報，用原本的 `CWA_API_KEY`，沒設定就略過。
  - 投資頁多一張除權息卡片，跟收盤價一起讀同樣兩個來源的預告表。
  - 部署比 migration 先完成時，投資頁照常（頁面不讀寄送紀錄的表）；首頁的天氣與提醒與倒數兩張卡片讀不到新的欄位與表，那一兩分鐘顯示讀不到，其他卡片照常。剛好碰到排程的話那一次會失敗，下一次照常跑。
  - 要退回 v0.1.8 時可以用 Instant Rollback：舊程式不認得新的表與欄位，留著不影響，寫入時新欄位用預設值。
- **部署的空窗期**：Vercel 部署與 db-migrate 同時進行，有一小段時間（通常一兩分鐘）程式與資料表的版本會對不上。建議部署當下先不要操作網站，兩邊都完成再用。
  - **部署比 migration 先完成**：新程式讀不到新的欄位或表，用到它們的頁面會出錯（改到帳號的表時登入也會失敗一下子），migration 跑完就恢復。
    - **webhook 的通知可能遺失**：這段時間 Twitch 的開台、YouTube 的新影片推送照樣會記下開台紀錄與影片，但新程式要讀的追蹤表還沒建好，通知發不出去，之後也不會補發。部署完成後的開台、新影片照常通知。
  - **migration 比部署先完成**：舊程式照常運作；新增的欄位它不認得，寫入時用預設值。例外是 v0.1.8：被刪掉的欄位舊程式讀寫會出錯（說明在 `v0.1.8` 標籤的 `docs/deploy.md`）。
  - 多人化部署時舊程式留下的欄位與資料，v0.1.8 已經收斂：刪掉主播表、頻道表單人版的 `notify_enabled`，先刪掉 `user_id` 是 null 的列，再把 `user_id` 改成 NOT NULL。

## 回滾與部署保護

### 有成員之後只能往前修，不能回滾到多人化以前的版本

> 其他不能回滾的版本（見〈[之後的部署](#之後的部署)〉）：
>
> - 升級到 v0.1.6 之後不能回到 v0.1.5：舊程式會把「到期請我確認」的固定收支照原日自動記帳。
> - 升級到 v0.2.2 之後不能回到 v0.2.0：v0.2.2 的 migration 刪掉了 v0.2.0 的查詢還會讀的 `zh_captions`，回到 v0.2.1 可以。
> - v1.6.0 起打開 Supabase 的強制加密之後，不要回到 v1.6.0 以前的版本：舊程式連資料庫不加密，會被拒絕連線，整個網站讀不到資料；真的要回去時先關掉強制加密（連線字串本來就有 `?sslmode=require` 的不受影響）。
> - 升級到 v1.5.0 之後不要回到 v1.3.x：v1.5.0 的 migration 刪掉了 v1.3.x 的除權息排程還會讀寫的 `savings_dividend_notices`，回去之後那個排程每天都會失敗；回到 v1.4.0 可以。
> - 升級到 v0.1.8 之後不能回到 v0.1.7：v0.1.8 的 migration 刪掉了 v0.1.7 的查詢還會用到的欄位與表，回去之後理財、Twitch、YouTube 都會出錯。Hobby 方案的 Instant Rollback 會回到上一個 production 部署（就是 v0.1.7），不要按。
>
> 下面說的是多人化以前的版本（v0.1.0）。

- 一旦有成員（邀請了別人註冊），就不能把網站還原到 v0.1.0 或任何多人化以前的版本：不論是 Vercel 的 Instant Rollback、Promote 舊的部署，還是重新部署舊的 commit。出問題時開 `hotfix/` 的 PR 修好再合併。
- 原因：舊程式只有一個使用者，讀資料時不分擁有者、也不認得角色與停用。登入 cookie 的格式沒變，成員手上的 cookie 在舊版照樣有效，登入後看得到、改得到所有人的資料（包括站長的追蹤名單、記帳與 HoYoLAB 帳號），被停用的人也一樣進得去。
- **建議**：升級成功、確認新版正常之後，發第一個邀請之前，先到 Vercel → 專案 → **Deployments**，把多人化以前的 production 部署一個一個點開 → 右上角 **⋯** → **Delete** 刪掉。Hobby 方案的 Instant Rollback 只能回到上一個 production 部署，刪掉之後就不會誤按回到單人版（刪掉的部署 30 天內可以在 Settings → Security → Recently Deleted 救回來）。
- **真的必須回滾時（緊急）**：先讓成員的 cookie 與密碼都失效，再回滾。
  1. 到 Supabase → SQL Editor，二選一：刪除成員帳號（他們的資料會跟著刪除），或保留資料、只讓密碼失效：

     ```sql
     -- 刪除成員帳號
     DELETE FROM core_users WHERE role = 'member';
     -- 或：保留資料，把成員的密碼雜湊改成無效值，誰都登入不了
     UPDATE core_users SET password_hash = 'invalid' WHERE role = 'member';
     ```

  2. 到 Vercel 把 `SESSION_SECRET` 換成新的值（產生方式見 [密鑰管理](secrets.md#產生亂數密鑰)）。用新值建置的部署上線後，所有人的登入 cookie 都會失效，站長也要重新登入。
  3. 再讓舊版上線：環境變數要重新建置才會生效，所以用舊部署的 **Redeploy**（重新建置），不要用 Instant Rollback（它只是把網址切回當時建好的部署，用的還是舊的 `SESSION_SECRET`）。
  4. 修好之後重新部署新版，再到「管理」頁替保留下來的成員產生重設密碼連結（或在電腦上用 `npm run account passwd <帳號>`）。

### Deployment Protection 要保持開啟

- 每一次部署都有自己的專屬網址（`allhub-project-<亂碼>-<帳號>.vercel.app`），舊的部署也一直打得開。沒有保護的話，任何人只要知道網址就能用舊版的程式連到正式資料庫，等於繞過了上面「不能回滾」的限制。
- 到 Vercel → 專案 → **Settings** → **Deployment Protection**（新介面在側邊欄的 **Security** 裡）：**Vercel Authentication** 保持開啟，範圍選 **Standard Protection**（預設值）。這樣每次部署的專屬網址都要先登入 Vercel 才看得到，正式網址（`allhub-project.vercel.app`、自己的網域）照常公開。
- 不要選 **All Deployments**：正式網址也會要求登入，Twitch、YouTube 的推送與排程都會被擋下。
- 確認方法：用無痕視窗打開某個部署的專屬網址，應該會被導到 Vercel 的登入頁。官方說明：[Deployment Protection](https://vercel.com/docs/deployment-protection)。

### GitHub Actions 的保護

- **action 釘在 commit SHA**：workflow 的 `uses:` 都寫成完整的 commit SHA，後面註解版本（例如 `actions/checkout@<sha> # v7.0.1`）。標籤可以被 action 的作者（或盜用他帳號的人）改指到別的程式碼，SHA 不行；db-migrate 拿得到正式資料庫的連線字串，不能讓別人換掉它跑的程式。
- **要求一律釘 SHA**：到 GitHub repo → **Settings** → **Actions** → **General** → **Actions permissions**，勾選 **Require actions to be pinned to a full-length commit SHA**，按 **Save**。之後沒釘 SHA 的 workflow 會直接失敗，不會不小心用到標籤。
- **升級 action**：用 `gh api repos/actions/checkout/git/ref/tags/v7` 查標籤指到哪裡。`object.type` 是 `commit` 就用它的 `sha`；是 `tag`（annotated tag）的話，再用 `gh api repos/actions/checkout/git/tags/<那個 sha>` 查到 commit 的 SHA。改完 `uses:` 也改後面的版本註解。
- **db-migrate 不跑安裝腳本**：安裝套件用 `npm ci --ignore-scripts`，套件的安裝腳本在拿得到連線字串的機器上不會執行；drizzle-kit 不需要安裝腳本也能套用 migration。
- **`MIGRATION_DATABASE_URL` 照舊是 repo 層級的 secret**：站長的決定，只有站長能推分支，風險可以接受，不另外建 environment。
- **手動排程只印狀態碼**：`cron.yml` 不給 `GITHUB_TOKEN` 任何權限，log 只印 HTTP 狀態碼；不是 2xx 時 workflow 失敗，排程本身成功或失敗看網站的系統狀態頁。

### Supabase 的 Data API 建議關閉

- 網站用 Postgres 連線字串直接連資料庫，用不到 Supabase 的 Data API（PostgREST）。
- v0.1.4 起每張資料表都開了 RLS、沒有 policy：Data API 開著的話，拿到專案 anon key 的人也一列都讀寫不到。v0.1.3 以前沒有開，拿到 anon key 就能透過 REST 讀寫所有資料表；Supabase 寄來的安全通知「Table publicly accessible」（`rls_disabled_in_public`）說的就是這件事。
- 用不到的入口還是關掉比較好。到 Supabase 的專案 → **Integrations** → **Data API**，二選一：
  - **Overview** 分頁：關掉 **Enable Data API**（建議）。
  - **Settings** 分頁：在 **Exposed schemas** 取消勾選 `public`，按 **Save**。
- 關掉之後網站照常運作（不影響連線字串）。畫面跟這裡不一樣時，以官方說明為準：[Securing your API › Disable the Data API](https://supabase.com/docs/guides/api/securing-your-api#disable-the-data-api)。
- 確認：Supabase 的專案 → **Advisors** → **Security Advisor**，沒有 `rls_disabled_in_public` 就好（升級到 v0.1.4 之後才會消失）。

### 資料庫連線的加密

- **一律加密並驗證憑證**：網站、db-migrate 與 `npm run account` 連 Supabase 時一律用 TLS，並驗證伺服器的憑證是 Supabase 的根憑證（Supabase Root 2021 CA，放在 `src/core/db/supabase-ca.ts`）簽的、主機名稱也對得上。有人在中間冒充資料庫時，連線會在送出帳號密碼之前中斷。
- **連線字串不用加 `sslmode`**：程式的設定會蓋過網址的 `sslmode`。只寫 `?sslmode=require` 的話 postgres 套件只加密、不驗證憑證，這就是以前的情形。
- **本機不加密**：主機是 `localhost`、`127.0.0.1`、`::1` 時不加密（本機的 PGlite 與 E2E）。
- **自架時用的不是 Supabase**：其他主機一律加密並用系統內建的 CA 驗證（`verify-full`）。伺服器的憑證是公開的 CA 簽的（例如 Let's Encrypt）就照常能連；用自己的 CA 的服務（例如 AWS RDS）、自己簽的憑證或用 IP 位址連線的會連不上，要在 `src/core/db/tls.ts` 帶上那個 CA 的根憑證。
- **打開 Supabase 的強制加密（建議）**：升級到有這項檢查的版本（v1.6.0 起）、確認網站與 db-migrate 都正常之後，到 Supabase 的專案 → **Database** → **Settings** → **SSL Configuration**，打開 **Enforce SSL on incoming connections**。之後資料庫拒絕所有沒加密的連線。打開後再點幾個頁面、手動跑一次 db-migrate 確認。畫面跟這裡不一樣時，以官方說明為準：[SSL Enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)。
- **根憑證 2031-04-26 到期**：要在那之前換成 Supabase 新的根憑證（同一頁的 **Download certificate**），換掉 `src/core/db/supabase-ca.ts`，`src/core/db/__tests__/tls.test.ts` 的指紋與到期日也一起改成新憑證的。沒換的話到期後網站與 db-migrate 都連不上資料庫。

### 網站覺得慢時看資料庫的耗時

Vercel 的專案 → **Logs**，搜尋 `[db]`。網站只記耗時、指令與資料表名稱，不記 SQL 的條件與參數：

- `[db] 建立連線 120ms`：新的執行個體第一次連資料庫（冷啟動），每條連線一行。這個數字很大、又常出現時，慢在連線。
- `[db] 最近 200 個查詢 中位數 4ms p95 15ms 最久 80ms`：每 200 個查詢一行，是送出到收完結果的時間。中位數接近 Vercel 到 Supabase 一個來回的時間時，查詢本身不慢，慢在來回的次數。
- `[db] 慢查詢 select travel_items 共 450ms 送出後 350ms`：從排隊到收完結果超過 300ms 的查詢。「共」比「送出後」大很多時，是在等連線池或同一條連線上的前一個查詢。
- `[db] 等連線池 150ms`：同時的查詢比連線多（`DATABASE_POOL_MAX`，預設 5）。常出現時再考慮調高。

## 防機器人與被攻擊時

網址是公開的，難免有機器人來掃。網站本身已經做了這些（細節見 [架構 › 安全](architecture.md#安全)）：

- **不讓搜尋引擎收錄**：`/robots.txt` 請所有爬蟲都不要抓（`Disallow: /`），每一頁也帶 `noindex, nofollow`。
- **只能用邀請註冊**：`/register` 沒有有效的邀請碼就不顯示表單，送出時再檢查一次；表單有機器人才會填的隱藏欄位（蜜罐）。
- **註冊次數限制**：同一個 IP 每小時最多送出 10 次註冊、用錯 10 次邀請碼。計數存在資料庫（IP 只存雜湊），多個執行個體也看得到同一個數字。
- **登入次數限制**：同一個 IP 在 15 分鐘內錯 5 次就鎖 15 分鐘（記憶體，多個執行個體時只是盡力而為）；同一個帳號連錯 5 次也會鎖 15 分鐘，之後每 5 次鎖 30、60 分鐘（存在資料庫，換 IP 也一樣）。
- **圖形驗證碼**：登入與註冊都要輸入，每張只能送出一次；偽造或改過的驗證碼 cookie 在寫進資料庫之前就會被擋下。
- 再用 Vercel Firewall 在前面擋一層。

下面是在網頁上的設定，介面用語以 2026 年 10 月的 Vercel 文件為準；畫面跟這裡不一樣時，以連結的官方文件為準。

**1. Vercel Firewall：限制登入、註冊與驗證碼圖片的次數**

Hobby（免費）方案每個專案只能建 1 條 rate limiting 規則（[官方說明：WAF Rate Limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)），所以用 OR 讓同一條規則同時涵蓋登入、註冊與驗證碼圖片：

1. 到 Vercel → 專案 → 側邊欄的 **Firewall** → 右上角的 **Configure**（有時收在 **⋯** 裡）→ **+ New Rule**（有的介面是 **Add New…** → **Rule**）。已經有舊的「登入次數限制」規則的話，直接編輯它。
2. 名稱填 `登入與註冊次數限制`。
3. 在 **Configure** 的 **If** 依序加五個條件（每加一個條件都要選它跟上一個條件的關係，[官方說明：Custom Rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)）：
   - **Request Path**、**Equals**、`/login`
   - **AND**：**Method**、**Equals**、`POST`
   - **OR**：**Request Path**、**Equals**、`/register`
   - **AND**：**Method**、**Equals**、`POST`
   - **OR**：**Request Path**、**Equals**、`/api/auth/captcha`

   OR 會把條件分成三組，組內用 AND，所以意思是「POST `/login`」或「POST `/register`」或「`/api/auth/captcha`」（驗證碼圖片，不限方法）。存好後打開規則確認畫面上是三組。已經有舊的兩組規則的話，在最後加上第三組就好。
4. **Then** 選 **Rate Limit**（第一次建立時會跳出 **Rate Limiting Pricing** 的說明，按 **Continue**）：
   - 計算方式用 **Fixed Window**。
   - **Time Window** 填 `60s`，**Request Limit** 填 `20`。
   - 計算依據（key）選 **IP**。
   - 超過時的動作選 **Deny**（預設是回 429）。
5. 按 **Save Rule**，再按右上角的 **Review Changes** → **Publish**。規則立刻生效，不用重新部署。

- 登入表單送出的是 POST `/login`、註冊表單送出的是 POST `/register?code=…`（都是 Server Action），驗證碼圖片是 GET `/api/auth/captcha?for=login`（或 `register`）。Request Path 不含 `?` 後面的部分，所以都比對得到；一般瀏覽登入頁、註冊頁（GET）不受影響。
- 為什麼也算驗證碼圖片：每載入一張就會簽發新的驗證碼 cookie，機器人大量要圖也會被擋下。
- 次數是三者合計、依 IP 計算：同一個 IP 一分鐘最多 20 次。打開登入或註冊頁、按「換一張」、送出後換新圖都會載入一張驗證碼，所以一般使用者一分鐘大約能送出 9–10 次；搭配驗證碼與帳號鎖定，仍然猜不了密碼。被擋時等一分鐘就會恢復。
- 想先觀察的話，動作可以先選 **Log**，到 Firewall 的總覽看過流量再改成 **Deny**。
- Hobby 方案的 rate limiting 含 1,000,000 次 allowed requests；計數是各區域分開算的。

**2. 被攻擊時：打開 Attack Mode**

Attack Mode（舊名 Attack Challenge Mode，所有方案都免費；[官方說明：Attack Mode](https://vercel.com/docs/vercel-firewall/attack-mode)）打開後，訪客要先通過瀏覽器的驗證才能進入網站。

1. 到 Vercel → 專案 → 側邊欄的 **Firewall** → **Bot Management**。
2. 在 **Attack Mode** 選 **Enable**。攻擊結束後回到同一個地方選 **Disable**。

- Vercel 平常就會自動擋 DDoS，Attack Mode 只在被針對性攻擊時才開，不要一直開著。
- 自己帳號的 Vercel Cron（`vercel.json` 的排程，每個小時一次）會自動放行。
- 不在 Vercel 已知機器人名單裡的請求可能會被擋，例如 Twitch 的開台通知、在 GitHub Actions 手動執行的排程。關掉之後到 Twitch 頁按「同步訂閱」確認訂閱狀態，需要的話手動補跑排程（見 [架構 › 排程](architecture.md#排程)）。

**3. 三個帳號都開兩步驟驗證**

Vercel 與 GitHub 是密鑰的正本，Supabase 放著資料庫，帳號被盜就等於外洩。

| 帳號 | 在哪裡開 | 官方說明 |
|---|---|---|
| Vercel | [帳號設定的 Authentication](https://vercel.com/account/settings/authentication#two-factor-authentication) → 打開 Two-factor Authentication 的開關 | [Two-factor Authentication](https://vercel.com/docs/two-factor-authentication) |
| GitHub | 右上角頭像 → **Settings** → **Password and authentication** → **Enable two-factor authentication** | [Configuring two-factor authentication](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication) |
| Supabase | [帳號設定的 Security](https://supabase.com/dashboard/account/security)，用驗證器 App（TOTP） | [Multi-factor authentication](https://supabase.com/docs/guides/platform/multi-factor-authentication) |

- 設定完會拿到備用碼（recovery codes），存在安全的地方：手機遺失時要靠它登入。

## 邀請成員

網站只能用邀請連結註冊。完整的邀請連結只在建立的那一頁看得到（重新整理或離開就沒了），資料庫只存它的雜湊。

1. 用站長帳號登入，點導覽列右上角的人像圖示 →「管理」（`/admin`，只有站長看得到）。
2. 按頁首右上角的「建立邀請連結」，在彈出的視窗選期限（1、7 或 30 天）、可以註冊幾個帳號（1、5 或 10 次）與開放哪些功能（至少一個，之後可以到他的面板再開），需要的話填備註（只有站長看得到，例如「給小明」），按「建立邀請連結」。
3. 建好後連結顯示在另一個視窗裡，按「複製連結」，用私訊傳給對方。關掉視窗後還可以按頁首的「再看一次連結」（再建一條失敗時，上一條也還在）；重新整理或離開這一頁就沒了，弄丟就再建一個。
4. 對方打開連結，填帳號、密碼（兩次），勾選同意使用聲明（`/terms`），按「建立帳號」後就會直接登入。新帳號一律是一般成員。
5. 回到「管理」頁可以看到新帳號，邀請的「已用」次數也會加一。點使用者表格的一列打開那個人的面板（寬螢幕在右邊，手機是整頁，按「回到清單」回來），下面的停用、重設密碼、解除鎖定與刪除都在面板裡做。表格可以搜尋名稱或帳號，篩選全部、成員（還在用的）或停用。

- **撤銷**：還有效的邀請可以按「撤銷」，之後就不能再用它註冊；已經註冊的帳號不受影響。卡片裡有效的邀請列在上面，已用完、已過期與已撤銷的收在「已失效（N）」裡，點開才看得到。
- **停用與恢復**：在他的面板按「停用帳號」等於把帳號凍結：對方會立刻被登出、不能再登入；排程不再用他的 HoYoLAB cookie 簽到、查便箋、發提醒或自動兌換，也不替他自動記固定收支、不寫網站通知給他。他的資料、追蹤名單與共用的訂閱都保留（他追蹤的主播與頻道不會被當成沒人追蹤而刪掉）。按「恢復帳號」就照常運作，但他要重新登入：停用前的登入狀態不會恢復，手機通知也在停用時關掉了，要請他在手機的通知頁重新開啟。站長不能停用或刪除自己。
- **最後上線**：使用者表格的「最後上線」寫出多久以前（例如「3 天前」），方便找出很久沒來、可以清掉的帳號。開著網站就算上線，每小時最多記一次，所以一小時內的寫「1 小時內」；v1.3.0 之前沒有記，升級後還沒來過的人寫「還沒有上線紀錄」。只有站長看得到（使用聲明有寫）。
- **解除鎖定**：連錯密碼被暫時鎖定的帳號，管理頁最上面的「要注意」與他的面板會顯示「鎖定中，到 HH:mm」，兩個地方都可以按「解除鎖定」，只把失敗次數歸零，不改密碼、也不影響停用狀態。
- **重設密碼連結**：成員忘記密碼時，在他的面板按「產生重設密碼連結」→「產生連結」，連結顯示在另一個視窗裡，按「複製連結」用私訊傳給他（關掉視窗後面板裡多一個「再看一次重設密碼連結」，換到別人、重新整理或離開這一頁就沒了，弄丟就再產生一條）。他打開連結、輸入兩次新密碼就設好了，不用登入；設好後會回到登入頁，用新密碼登入。
  - 連結 1 小時內有效、只能用一次；他設好新密碼後所有裝置上的登入都會失效，手機通知也要重新打開，登入鎖定一起解除。
  - 連結沒有存在資料庫，產生後收不回來：同一個人可以同時有好幾條，在用掉、過期，或他改了密碼、被停用之前都有效（站長要讓還沒用的連結失效，可以先停用再恢復他的帳號）。
  - 不能替自己或已停用的帳號產生；站長自己忘記密碼還是用下面的 `npm run account passwd <帳號>`。
- **刪除帳號**：在他的面板最下面按「刪除帳號與資料」（會先確認）。成員也可以在「帳號設定」頁輸入密碼刪除自己的帳號；最後一個未停用的站長不能刪除自己。刪除時，他建立的邀請、網站通知、追蹤名單、保留的影片、加密的 API Key 與 HoYoLAB cookie、理財資料會一起刪除；他發起的翻譯留給其他人，但不再連到他。
- **各自的資料**：每個人的追蹤名單、翻譯設定與 API Key、HoYoLAB 帳號、理財與通知都是分開的，站長在網站上也看不到成員的資料；只有 YouTube 翻譯好的字幕是共用的（見 [模組設定與使用 › 多人使用](modules.md#多人使用)）。

## 帳號管理

```bash
npm run account create          # 建立帳號：第一個是站長，之後的是一般成員；依提示輸入帳號與密碼（密碼不顯示、要輸入兩次）
npm run account passwd <帳號>    # 重設密碼並解除登入鎖定；這個帳號在所有裝置上的登入與手機通知都會失效（成員忘記密碼改用管理頁的重設密碼連結）
npm run account unlock <帳號>    # 只解除登入鎖定（失敗次數歸零），不改密碼；站長自己被鎖住時用這個
npm run account list            # 列出帳號、角色（站長／成員）與是否停用，用 tab 分隔
```

- ⚠️ **連到哪個資料庫**：這個指令不讀 `.env.local`。有環境變數 `DATABASE_URL` 就用它；沒有的話會提示貼上連線字串（輸入時不顯示）。每次都會先印出連到哪個主機（不會停下來等你確認：`create`、`passwd` 在輸入帳號密碼前可以按 Ctrl-C 取消）。
- **操作正式資料庫**：依提示貼上 Supabase 的 Session pooler（5432）連線字串。不要寫在指令前面，以免連同密碼留在 shell 的歷史紀錄。
- **連線字串不完整時**：缺 port 或資料庫名稱（例如貼上時在主機名稱中間斷行，後半段會被當成帳號）會直接報錯「連線字串不完整，可能複製時中間斷行了」，不會繼續問帳號。重新複製一次，結尾應該是 `:5432/postgres`。
- **操作本機資料庫**：本機的連線字串沒有機密，可以寫在指令前面：
  - Mac／Linux：`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres npm run account create`
  - Windows PowerShell：`$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres"; npm run account create`
  - PowerShell 這樣設定的值會留在同一個視窗，之後的 `npm run account` 也會用它；用完執行 `Remove-Item Env:DATABASE_URL`。
- **不是互動終端機時**（例如接管線或在腳本裡執行）：沒有 `DATABASE_URL` 會直接報錯，要用上面的寫法先設定環境變數。
- **連不上資料庫時**：會用中文說明原因（主機拒絕連線、找不到主機、密碼錯誤、連線逾時等），並提示檢查連線字串的主機、port 和密碼；訊息不會顯示連線字串或密碼。
- **為什麼只能用邀請註冊**：網址是公開的，開放註冊的話會被灌帳號或被搶走帳號名稱。所以第一個帳號在自己電腦上建立，其他人要有站長的邀請連結；原始碼與部署設定裡都沒有密碼。
- **帳號規則**：3–32 個字元，只能用英文小寫、數字、`_`、`.`、`-`，大寫會存成小寫。
- **密碼規則**：8–256 個字元，要同時有英文大寫與小寫（網站註冊、改密碼與這個指令都一樣）。指令裡的密碼只能在提示出現後輸入，不能寫在命令列。
- **在網站上改密碼或刪除帳號**：點導覽列右上角的人像圖示 →「帳號設定」（`/account`）。改密碼後這台裝置保持登入，其他裝置都會被登出；刪除帳號要再輸入一次密碼並確認。
- **登出**：點人像圖示 →「登出」，手機與電腦都一樣。帳號頁也有「登出這台裝置」。
- **登出其他裝置**：帳號頁上方的「登出其他裝置」，在視窗裡再輸入一次目前的密碼。這台裝置保持登入，其他裝置（包括被別人拿走的登入 cookie）都要重新登入，其他手機的通知也會關掉，要再打開。懷疑登入被盜用、或在別人的電腦登入後忘了登出時用；懷疑密碼也外洩了就直接改密碼（一樣會登出其他裝置）。
- 登入狀態會保留 30 天。
- **登入被鎖住**：同一個帳號連錯 5 次會鎖 15 分鐘，之後每連錯 5 次鎖 30、60 分鐘。畫面一律只顯示「帳號或密碼錯誤」（不透露帳號是否存在或被鎖），等時間過了再試。
  - 成員被鎖住：站長在「管理」頁的使用者清單會看到「鎖定中，到 HH:mm」，按「解除鎖定」即可，不會改密碼。
  - 站長自己被鎖住（進不了管理頁）：在電腦上執行 `npm run account unlock <帳號>`，不改密碼；忘記密碼才用 `passwd`。
  - 有人一直故意猜某個帳號時，鎖定會一再出現；可以在 Vercel Firewall 擋掉那個 IP（見 [防機器人與被攻擊時](#防機器人與被攻擊時)）。
- **忘記密碼**：成員請站長在「管理」頁產生重設密碼連結（見 [邀請成員](#邀請成員) 的重設密碼連結），不用在電腦上連正式資料庫；站長自己忘記密碼在電腦上用 `npm run account passwd <帳號>` 重設。

## 換成自己的網域

`PUBLIC_BASE_URL` 只用在兩個地方：Twitch EventSub 與 YouTube WebSub 的 callback 網址。通知裡的連結都是站內路徑或外部網站，不受影響。所以換網域要做兩件事：換網址，以及讓兩邊的訂閱改送到新網址。

1. **加網域**：到 Vercel → 專案 → Settings → Domains 加入網域，照指示設定 DNS，等到 `https://新網域` 能正常打開。
   - `PUBLIC_BASE_URL` 要用直接提供網站、不會轉址的主機名稱。例如 apex 會轉到 www 時，就用 www。
   - 原因：callback 與排程都不會跟著轉址。
2. **先移除 Twitch 主播（還在舊網址時做）**：請每個人記下自己追蹤的主播、頻道與各自的通知開關，然後在 Twitch 頁把主播全部取消追蹤。
   - 主播的訂閱是共用的：追蹤那位主播的最後一個人取消時，才會一併刪掉 Twitch 上的訂閱。
   - 如果先換網址再移除，舊訂閱會留在 Twitch 上，繼續送到仍然能打開的 vercel.app，造成重複的開台通知。
3. **更新網址**：到 Vercel 把 `PUBLIC_BASE_URL` 改成新網址（例如 `https://hub.example.com`），GitHub Secrets 的 `HUB_URL` 也改成同一個網址，然後到 Vercel 按 Redeploy。
4. **在新網址登入**：
   - 登入 cookie 是跟著網域的，所以要重新登入。
   - 各模組的提醒方式（提示音、瀏覽器通知）存在瀏覽器裡，也要在新網址重新設定。
5. **加回 Twitch 主播**：每個人重新追蹤，新的訂閱會指向新網址。重新設定通知開關，再按「同步訂閱」確認狀態。
6. **YouTube 頻道**，兩種做法：
   - **不動**：`youtube:renew` 會在租約剩不到 2 天時改用新網址續訂，最慢約 3–4 天全部換好。頻道列表上的到期日更新了，就代表那個頻道換好了。在那之前，舊訂閱仍然送到 vercel.app，所以這段期間不要讓 vercel.app 轉址。
   - **想立刻換**：追蹤這個頻道的每個人都取消追蹤再加回來（最後一個人取消時才會取消舊的訂閱）。通知開關會變回開啟，要再設定一次。
7. **確認手動執行排程**：到 GitHub → Actions → **cron** → Run workflow，確認 log 裡是 `HTTP 200`（GitHub Secrets 的 `HUB_URL` 只用在這裡），再到網站的系統狀態頁看那個排程剛跑完的結果（公開 repo 的 log 誰都看得到，所以只印狀態碼、不印回應內容）。如果 `HUB_URL` 是會轉址的網址，log 會印出 `HTTP 307`、`HTTP 308` 這類狀態碼，workflow 失敗，排程沒有執行。
8. **（選用）轉址舊網域**：確認全部換好之後，才在 Vercel 把 vercel.app 轉址到新網域。
