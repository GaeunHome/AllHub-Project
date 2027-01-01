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

網站、資料庫與排程都在雲端執行，部署之後電腦不用開著。密鑰只放在 Vercel 的環境變數與 GitHub Secrets，電腦上不保存。

## 事前準備

- Supabase、Vercel 與 GitHub 帳號，三個都要開兩步驟驗證（見 [防機器人與被攻擊時](#防機器人與被攻擊時)）。
- Node.js 24.2 以上，clone 這個 repo 並執行 `npm install`：產生亂數密鑰與建帳號時會用到。macOS、Linux、Windows 都可以。
- 要用 Twitch 模組的話，另外建一個 Twitch 應用程式（見 [模組設定與使用](modules.md#twitch)）。

## 1. Supabase：建專案、取得兩個連線字串

1. 到 [supabase.com](https://supabase.com) 建專案，Region 選 Tokyo（Northeast Asia），記下資料庫密碼。
2. 專案頁上方按 **Connect**，複製下面兩個連線字串並填入密碼。密碼裡的 `@`、`#`、`?` 等字元要做百分比編碼。不用加 `sslmode`（見 [資料庫連線的加密](#資料庫連線的加密)）。

| 連線字串 | 用途 | 填到 |
|---|---|---|
| **Transaction pooler**（port 6543） | Vercel 上的網站用，serverless 會開很多短連線 | Vercel 的 `DATABASE_URL` |
| **Session pooler**（port 5432） | GitHub Actions 跑 migration、在電腦上執行 `npm run account`。GitHub 的機器只有 IPv4，連不到 IPv6 的 Direct connection | GitHub Secrets 的 `MIGRATION_DATABASE_URL`；`npm run account` 提示時貼上 |

3. 建議關掉 Supabase 的 Data API（見 [Supabase 的 Data API 建議關閉](#supabase-的-data-api-建議關閉)）。

## 2. Vercel：匯入 repo、填環境變數

1. 程式碼要放在自己的 GitHub repo：另外部署一份時先 fork [GaeunHome/AllHub-Project](https://github.com/GaeunHome/AllHub-Project)，之後才拉得到新版（見 [自架的人怎麼升級](#自架的人怎麼升級)）。
2. 在電腦上產生亂數密鑰（指令見 [密鑰管理 › 產生亂數密鑰](secrets.md#產生亂數密鑰)），會印出五行 `名稱=值`。
3. 到 [vercel.com](https://vercel.com) → Add New → Project → Import 這個 repo。
   - Project Name 填 `allhub-project`，其他保持預設。
   - 展開 **Environment Variables**，把下面這段換成實際的值後整段貼上（上一步印出的五行可以直接貼）：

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

   - `PUBLIC_BASE_URL` 先填 `https://<Project Name>.vercel.app`，名稱被別人用走時網址會不一樣，步驟 4 再確認。每個值是什麼見 [密鑰管理](secrets.md)。
   - 按 Deploy。
4. 部署完到 **Settings** → **Environment Variables** 檢查：每個變數的 Environments 只勾 **Production**，`ENCRYPTION_KEY` 不要勾 Sensitive（原因見 [密鑰管理 › 填到 Vercel](secrets.md#填到-vercel)）。
5. 函式區域（`hnd1` 東京）與排程（每個 UTC 小時一條）都寫在 `vercel.json`，不用到後台設定。到 **Settings** → **Functions** 確認 **Fluid Compute** 開著（新專案預設開啟）：排程沒有設 `maxDuration`，同一個小時的排程靠它的預設 300 秒跑完。
6. **Settings** → **Deployment Protection** 維持預設的 Vercel Authentication（Standard Protection），原因見 [Deployment Protection 要保持開啟](#deployment-protection-要保持開啟)。
7. **Settings** → **Git** 的 **Git Fork Protection** 維持開啟（預設）：別人從 fork 開的 PR 要你核准才會建 Preview。

## 3. GitHub Secrets：填三個

到 GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**：

- `MIGRATION_DATABASE_URL`：Session pooler（5432）的連線字串。
- `CRON_SECRET`：跟 Vercel 的 `CRON_SECRET` 一樣。
- `HUB_URL`：網站網址，跟 `PUBLIC_BASE_URL` 一樣，結尾不要 `/`。

後兩個只在 Actions 頁面手動執行排程時用；平常的排程由 Vercel Cron 呼叫。

## 4. 重新部署

1. 在 Vercel 的專案頁確認網站的實際網址，跟 `PUBLIC_BASE_URL`、`HUB_URL` 不一樣的話兩邊都改成實際網址。
2. Vercel → Deployments → 最新的部署 → **Redeploy**。環境變數改過之後都要重新部署才會生效。

## 5. 建資料表

用 fork 部署的，先到 fork 的 **Actions** 頁按啟用 workflow（GitHub 對 fork 預設不跑，之後的 migration 也靠它自動套用）。

到 GitHub repo → Actions → **db-migrate** → Run workflow，分支選 main；或用 `gh workflow run db-migrate.yml --ref main`。

- 確認 **migrate** 這個 job 真的有跑：GitHub Secrets 沒有 `MIGRATION_DATABASE_URL` 時，workflow 只提示「尚未設定 MIGRATION_DATABASE_URL，略過 migration」，但仍然顯示成功。
- 之後 `src/core/db/migrations/` 有變動的 PR 合併到 main 時會自動執行。

## 6. 建帳號、登入

**一定要等 db-migrate 跑完再建帳號**，資料表還沒建好時指令會失敗，並提示先套用 migration。

在電腦上的 repo 資料夾執行：

```bash
npm run account create
```

- 依提示貼上 Supabase 的 Session pooler（5432）連線字串（輸入時不顯示），確認印出的主機是 Supabase 再輸入帳號與密碼。不要寫成 `DATABASE_URL=… npm run account create`（原因見 [帳號管理](#帳號管理)）。
- **第一個帳號就是站長**：只有站長看得到「管理」頁，可以[邀請成員](#邀請成員)；之後再用這個指令建的都是一般成員。
- 建好後到網站登入。

## 自架的人怎麼升級

fork 這個 repo 部署的，照版本標籤升級：

1. 第一次：到自己 fork 的 **Actions** 頁按啟用 workflow，不然 db-migrate 不會自動套用 migration。
2. 收到新版通知：repo 右上角 **Watch** → **Custom** → 勾 **Releases**。
3. 升級前看 [更新紀錄](../CHANGELOG.md) 與〈[之後的部署](#之後的部署)〉，確認能不能直接跳到最新版。
4. 在電腦上把新版的標籤合併進自己的 main，再推上去：

   ```bash
   git remote add upstream https://github.com/GaeunHome/AllHub-Project.git   # 第一次才要
   git fetch upstream --tags
   git switch main
   git merge vX.Y.Z   # 要升到的版本
   git push origin main
   ```

5. Vercel 會自動部署，有 migration 時 db-migrate 同時套用。到 Actions 確認 db-migrate 跑完，再打開網站看一次。

- 不要按 GitHub 的 **Sync fork**：它拉的是 main 的最新狀態，會拿到已經合併、還沒發版的改動。剛 fork 時的 main 也可能比最新版多幾個這樣的改動，照常可以用，之後照標籤升級。
- 自己改過程式的話，合併標籤時的衝突要自己解決；改得越少越好升級。
- 只有最新版會修漏洞（見 [安全性政策（SECURITY.md）](../.github/SECURITY.md)）。

## 之後的部署

- 改動都走 PR（見 [參與 AllHub](../.github/CONTRIBUTING.md)），合併到 main 就自動部署。PR 的 Preview 部署沒有環境變數（密鑰只設在 Production），只用來確認能建置。
- 合併到 main 時 Vercel 部署與 db-migrate 同時進行，所以 migration 要跟線上還在跑的舊程式相容：一律先擴充（新欄位可為 null 或有預設值、新表直接加，不刪也不改舊欄位），等舊程式不再上線之後的版本才收斂（規則見 `.claude/rules/deploy.md`）。
- 一般的部署不會讓登入失效，只有換 `SESSION_SECRET`、改密碼或重建資料庫才會。
- 部署後伺服器的快取會清空，交通的車站清單要重新向 TDX 讀：部署完打開交通頁，把高鐵、台鐵、捷運各點一次（捷運要讀三個系統，比較久），之後的人就不用等。

**一次跳好幾版**：`src/core/db/migrations/` 只留基準檔 `0000_baseline` 與這個 major 版累積的 migration，基準檔的時間戳記等於正式資料庫最後套用的那一個，db-migrate 會略過它。所以：

- 同一個 major 版裡可以直接升到最新：v3 從 v3.0.0 起，v2 是 v2.0.0 到 v2.6.0，v1 是 v1.3.0 到 v1.7.0。
- 跨 major 版時，先升到上一個 major 的最後一版、等 db-migrate 跑完再升：v1.x 先升到 v1.7.0，v2.x 先升到 v2.6.0。直接跳過去的話，db-migrate 會重跑基準檔，在第一張已經存在的表失敗並整批退回（資料不變），但新程式已經上線；這時部署上一個 major 的最後一版、手動跑 db-migrate，再升回來。
- v1.3.0 以前要一版一版升到 v1.3.0：部署每一版的標籤，等 db-migrate 跑完再升下一版。
- 中間每一版的說明都要看，有要手動做的照順序做。部署完成前的一兩分鐘，舊程式可能讀不到後面版本收斂掉的欄位，避開排程的時段（台北 0 點到 7 點）、不要正在用網站。
- 下面只列 v3 的說明。更早的版本的說明在 `v3.0.0` 標籤的 `docs/deploy.md`（`git show v3.0.0:docs/deploy.md`），再舊的在各自版本的標籤裡。

**從 v3.5.0 升級到 v3.6.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。韓文學習的課程地圖多了文法 5、6 級兩段。

**從 v3.4.7 升級到 v3.5.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。韓文學習的課程地圖多了文法 4 級兩段。

**從 v3.4.6 升級到 v3.4.7**：只升級開發工具用的 minimatch，程式、環境變數、排程與資料表都沒變，部署後跟原本一樣；v3.0.0 起可以直接升上來。

**從 v3.4.5 升級到 v3.4.6**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。資料庫驅動升級了，部署後在正式站連續操作幾分鐘，確認沒有卡住或變慢。

**從 v3.4.4 升級到 v3.4.5**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。部署後跟原本一樣。

**從 v3.4.3 升級到 v3.4.4**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。資料庫驅動升級了，部署後在正式站連續操作幾分鐘，確認沒有卡住或變慢。

**從 v3.4.2 升級到 v3.4.3**：只升級跑測試用的 vite，程式、環境變數、排程與資料表都沒變，部署後跟原本一樣；v3.0.0 起可以直接升上來。

**從 v3.4.1 升級到 v3.4.2**：只改文件，程式、環境變數、排程與資料表都沒變，部署後跟原本一樣；v3.0.0 起可以直接升上來。關掉 Data API 的人想清掉 log 裡的 `pg_pgrst_no_exposed_schemas` 錯誤，照 [Supabase 的 Data API 建議關閉](#supabase-的-data-api-建議關閉) 做（選做）。

**從 v3.4.0 升級到 v3.4.1**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。只拿掉用不到的國旗圖，部署後跟原本一樣。要退回 v3.4.0 時可以用 Instant Rollback。

**從 v3.3.0 升級到 v3.4.0**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。

- 絕區零的全身立繪由伺服器向 HoYoWiki 的公開介面（`sg-wiki-api-static.hoyolab.com`，不帶 cookie）讀，快取一天；讀不到時退回原本的胸像。
- 部署後確認：絕區零點一位代理人，寬螢幕左邊看得到全身立繪；手機打開星穹鐵道的角色，名字疊在立繪下方。
- 要退回 v3.3.0 時可以用 Instant Rollback（沒有新的表或欄位）。

**從 v3.2.0 升級到 v3.3.0**：推送前不用另外設定，環境變數沒變；v3.0.0 起可以直接升上來。

- db-migrate 套用 `0004_core_logs`（一開始設 `lock_timeout = 5s`）：只新增 `core_logs` 一張表（開了 RLS），不動既有的表，部署空窗期還在線上的 v3.2.0 照常運作。
- 排程：新的 core 排程 `logs:cleanup`（UTC 20 點）由 `/api/cron/hourly` 一起跑，`vercel.json` 不變。
- 部署後確認：Actions 的 db-migrate 成功；管理頁的系統狀態最下面有「錯誤與警告」，點「看紀錄」打得開；隔天系統狀態頁的 `logs:cleanup` 有紀錄。
- 要退回 v3.2.0 時可以用 Instant Rollback：舊程式不認得 `core_logs`，留著不影響，只是退回後不再寫新的紀錄。

**從 v3.1.3 升級到 v3.2.0**：推送前不用另外設定，環境變數與排程都沒變；v3.0.0 起可以直接升上來。

- db-migrate 套用 `0003_savings_bill_notes`（一開始設 `lock_timeout = 5s`）：只有一句 UPDATE，把理財備註還是「未記錄的刷卡（帳單差額）」的支出改成「X 月刷卡差額」，不改資料表結構，部署空窗期還在線上的 v3.1.3 照常運作。
- 部署後確認：Actions 的 db-migrate 成功；絕區零頁有調頻紀錄的摘要，點進去看得到各頻段的已墊；理財紀錄頁以前補記的刷卡備註是「X 月刷卡差額」。
- 要退回 v3.1.3 時可以用 Instant Rollback：資料表結構沒變，改好的備註在舊程式照樣顯示。

**從 v3.1.2 升級到 v3.1.3**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。只有 `package-lock.json` 的 semver 換成修好的版本，部署後跟原本一樣。要退回 v3.1.2 時可以用 Instant Rollback。

**從 v3.1.1 升級到 v3.1.2**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。

- 部署後確認：星穹鐵道打開一個角色，立繪整張完整、左右貼齊舞台的邊，沒有「看全圖」按鈕；手機上立繪滿寬。
- 要退回 v3.1.1 時可以用 Instant Rollback（沒有新的表或欄位）。

**從 v3.1.0 升級到 v3.1.1**：推送前不用另外設定，環境變數、排程與資料表都沒變，沒有 migration；v3.0.0 起可以直接升上來。

- 部署後確認：絕區零的代理人詳情立繪整張鋪滿框；理財填一張比紀錄多的帳單，紀錄頁補記的那筆備註是「X 月刷卡差額」。
- 要退回 v3.1.0 時可以用 Instant Rollback（沒有新的表或欄位）。

**從 v3.0.0 升級到 v3.1.0**：推送前不用另外設定，環境變數沒變。

- db-migrate 套用 `0002_zzz`（一開始設 `lock_timeout = 5s`）：只新增 `zzz_accounts`、`zzz_redeem_codes` 兩張表（都開了 RLS），不動既有的表，部署空窗期還在線上的 v3.0.0 照常運作。
- 排程：絕區零的電量、簽到、兌換、重新加密照 `info.ts` 的時段由 `/api/cron/hourly` 一起跑，`vercel.json` 不變。換 `ENCRYPTION_KEY` 時要等 `zzz:reencrypt` 也回報沒有失敗才刪舊金鑰（見 [密鑰管理](secrets.md)）。
- 部署後確認：Actions 的 db-migrate 成功；導覽列有絕區零、首頁的絕區零卡片在星穹鐵道旁邊；理財確認定期定額時退款日預設是成交後隔一個營業日。
- 要退回 v3.0.0 時可以用 Instant Rollback：舊程式不認得絕區零的兩張表，留著不影響。

**從 v2.6.0 升級到 v3.0.0**：推送前不用另外設定，環境變數沒變。v2.x 要先升到 v2.6.0。

- db-migrate 套用 `0001_savings_regular_prepay`（一開始設 `lock_timeout = 5s`）：`savings_transactions` 加可以是 null 的 `refund_of_id`（定期定額多扣的退款連到那筆買進，刪掉買進時一起刪）與它的索引，交割日的 check 換成較寬的。部署空窗期還在線上的 v2.6.0 照常寫入。
- 排程：`vercel.json` 換成 24 條 `/api/cron/hourly`，部署後 Vercel 自動換掉原本的 65 條；手動跑一個照舊用 `/api/cron/<排程>`。
- 部署後確認：Actions 的 db-migrate 成功；Vercel 專案的 Settings → Cron Jobs 只剩 `/api/cron/hourly`；過一個整點後，系統狀態頁那個小時的排程都有新的紀錄；理財確認定期定額時有成交價一格，扣款日是成交日的前一個營業日。
- 要退回 v2.6.0 時可以用 Instant Rollback：排程照那次部署的 `vercel.json` 回到 65 條；舊程式不讀 `refund_of_id`，定期定額的退款在舊程式是一筆普通的轉帳，扣款日早於成交日的買進在舊程式修改時，扣款日要改成不早於成交日。

**部署的空窗期**：Vercel 部署與 db-migrate 同時進行，通常有一兩分鐘程式與資料表的版本對不上，建議部署當下先不要操作網站。

- **部署比 migration 先完成**：新程式讀不到新的欄位或表，用到它們的頁面會出錯（改到帳號的表時登入也會失敗一下子），migration 跑完就恢復。這段時間 Twitch 的開台、YouTube 的新影片照樣記下，但通知可能發不出去，之後也不補發。
- **migration 比部署先完成**：舊程式照常運作，新增的欄位它不認得，寫入時用預設值。

## 回滾與部署保護

### 有成員之後只能往前修，不能回滾到多人化以前的版本

出問題時開 `hotfix/` 的 PR 修好再合併。下面這些都不能回去，不論是 Vercel 的 Instant Rollback、Promote 舊的部署，還是重新部署舊的 commit：

- **有成員之後不能回到多人化以前的版本（v0.1.0）**：舊程式讀資料時不分擁有者、也不認得角色與停用。登入 cookie 的格式沒變，成員的 cookie 在舊版照樣有效，登入後看得到、改得到所有人的資料（包括站長的記帳與 HoYoLAB 帳號），被停用的人也進得去。
- v0.1.6 起不能回到 v0.1.5：舊程式會把「到期請我確認」的固定收支照原日自動記帳。
- v0.1.8 起不能回到 v0.1.7：migration 刪掉了 v0.1.7 的查詢會用到的欄位與表，理財、Twitch、YouTube 都會出錯。
- v0.2.2 起不能回到 v0.2.0（刪掉了 `zh_captions`），回到 v0.2.1 可以。
- v1.5.0 起不要回到 v1.3.x（刪掉了 `savings_dividend_notices`，除權息排程會每天失敗），回到 v1.4.0 可以。
- 打開 Supabase 的強制加密之後，不要回到 v1.6.0 以前：舊程式連資料庫不加密，會被拒絕連線，整個網站讀不到資料。真的要回去時先關掉強制加密（連線字串本來就有 `?sslmode=require` 的不受影響）。

Hobby 方案的 Instant Rollback 只能回到上一個 production 部署。網站曾經跑過多人化以前的版本的話，發第一個邀請之前到 Vercel → 專案 → **Deployments**，把那些 production 部署點開 → **⋯** → **Delete** 刪掉，就不會誤按回到單人版（30 天內可以在 Settings → Security → Recently Deleted 救回來）。

**真的必須回滾到多人化以前時（緊急）**：先讓成員的 cookie 與密碼都失效，再回滾。

1. 到 Supabase → SQL Editor，二選一：刪除成員帳號（他們的資料會跟著刪除），或保留資料、只讓密碼失效：

   ```sql
   -- 刪除成員帳號
   DELETE FROM core_users WHERE role = 'member';
   -- 或：保留資料，把成員的密碼雜湊改成無效值，誰都登入不了
   UPDATE core_users SET password_hash = 'invalid' WHERE role = 'member';
   ```

2. 到 Vercel 把 `SESSION_SECRET` 換成新的值（見 [產生亂數密鑰](secrets.md#產生亂數密鑰)）。用新值建置的部署上線後，所有人的登入 cookie 都失效，站長也要重新登入。
3. 用舊部署的 **Redeploy** 讓舊版上線（重新建置才會用新的 `SESSION_SECRET`），不要用 Instant Rollback。
4. 修好之後重新部署新版，再到「管理」頁替保留下來的成員產生重設密碼連結（或用 `npm run account passwd <帳號>`）。

### Deployment Protection 要保持開啟

- 每一次部署都有自己的專屬網址（`allhub-project-<亂碼>-<帳號>.vercel.app`），舊的部署也一直打得開。沒有保護的話，知道網址的人就能用舊版的程式連到正式資料庫，繞過上面「不能回滾」的限制。
- 到 Vercel → 專案 → **Settings** → **Deployment Protection**（新介面在側邊欄的 **Security** 裡）：**Vercel Authentication** 保持開啟，範圍選 **Standard Protection**（預設值）。部署的專屬網址要先登入 Vercel 才看得到，正式網址（`allhub-project.vercel.app`、自己的網域）照常公開。
- 不要選 **All Deployments**：正式網址也會要求登入，Twitch、YouTube 的推送與排程都會被擋下。
- 確認：用無痕視窗打開某個部署的專屬網址，應該會被導到 Vercel 的登入頁（[官方說明](https://vercel.com/docs/deployment-protection)）。

### GitHub Actions 的保護

- **action 釘在 commit SHA**：workflow 的 `uses:` 寫成完整的 commit SHA，後面註解版本（例如 `actions/checkout@<sha> # v7.0.1`）。標籤可以被 action 的作者（或盜用他帳號的人）改指到別的程式碼，SHA 不行；db-migrate 拿得到正式資料庫的連線字串。
- **要求一律釘 SHA**：GitHub repo → **Settings** → **Actions** → **General** → **Actions permissions**，勾選 **Require actions to be pinned to a full-length commit SHA**，按 **Save**。之後沒釘 SHA 的 workflow 會直接失敗。
- **升級 action**：用 `gh api repos/actions/checkout/git/ref/tags/v7` 查標籤指到哪裡。`object.type` 是 `commit` 就用它的 `sha`；是 `tag`（annotated tag）的話，再用 `gh api repos/actions/checkout/git/tags/<那個 sha>` 查到 commit 的 SHA。後面的版本註解一起改。
- **db-migrate 不跑安裝腳本**：安裝套件用 `npm ci --ignore-scripts`，套件的安裝腳本不會在拿得到連線字串的機器上執行。
- `MIGRATION_DATABASE_URL` 照舊是 repo 層級的 secret，不另外建 environment（站長的決定：只有站長能推分支，風險可以接受）。
- `cron.yml` 不給 `GITHUB_TOKEN` 任何權限，log 只印 HTTP 狀態碼；不是 2xx 時 workflow 失敗，排程本身的結果看網站的系統狀態頁。

### Supabase 的 Data API 建議關閉

網站用連線字串直接連資料庫，用不到 Supabase 的 Data API（PostgREST）。每張資料表都開了 RLS、沒有 policy，拿到專案 anon key 的人也一列都讀寫不到，但用不到的入口還是關掉比較好。到 Supabase 的專案 → **Integrations** → **Data API**，二選一：

- **Overview** 分頁：關掉 **Enable Data API**（建議）。
- **Settings** 分頁：在 **Exposed schemas** 取消勾選 `public`，按 **Save**。

關掉之後網站照常運作。確認：專案 → **Advisors** → **Security Advisor** 沒有 `rls_disabled_in_public`。畫面跟這裡不一樣時以官方說明為準：[Securing your API › Disable the Data API](https://supabase.com/docs/guides/api/securing-your-api#disable-the-data-api)。

**關掉之後 log 每 30 秒出現一次 `schema "pg_pgrst_no_exposed_schemas" does not exist`（3F000）**：這是正常的。Supabase 關掉 Data API 時沒有停掉 PostgREST，只把它要讀的 schema 換成一個不存在的名稱，它讀不到就記一筆錯誤。網站不經過 PostgREST，所以不受影響，只是 Postgres 的 log 變多。

想清掉的話，到 **SQL Editor** 執行一次，讓它改讀一個空的 schema：

```sql
create schema pgrst_no_exposed_schemas;
alter role authenticator set pgrst.db_schemas = 'pgrst_no_exposed_schemas';
notify pgrst;
```

- 只多一個空的 schema 與 `authenticator` 角色的一項設定，網站的資料表與 db-migrate 都不受影響，Data API 照樣關著。
- 確認：一兩分鐘後到 **Logs** → **Postgres**，最新的紀錄不再出現這個錯誤。
- 以後要重新打開 Data API，打開前先執行 `alter role authenticator reset pgrst.db_schemas;` 與 `notify pgrst;`。
- 官方說明：[schema "pg_pgrst_no_exposed_schemas" does not exist](https://supabase.com/docs/guides/troubleshooting/schema-pg_pgrst_no_exposed_schemas-does-not-exist)。

### 資料庫連線的加密

- **一律加密並驗證憑證**：網站、db-migrate 與 `npm run account` 連 Supabase 時一律用 TLS，並驗證伺服器的憑證是 Supabase 的根憑證（`src/core/db/supabase-ca.ts`）簽的、主機名稱也對得上。有人在中間冒充資料庫時，連線會在送出帳號密碼之前中斷。
- **連線字串不用加 `sslmode`**：程式的設定會蓋過網址的 `sslmode`。只寫 `?sslmode=require` 的話 postgres 套件只加密、不驗證憑證。
- **本機不加密**：主機是 `localhost`、`127.0.0.1`、`::1` 時不加密（本機的 PGlite 與 E2E）。
- **自架時用的不是 Supabase**：一律加密並用系統內建的 CA 驗證（`verify-full`）。公開的 CA 簽的憑證（例如 Let's Encrypt）照常能連；用自己的 CA 的服務（例如 AWS RDS）、自己簽的憑證或用 IP 位址連線的會連不上，要在 `src/core/db/tls.ts` 帶上那個 CA 的根憑證。
- **打開 Supabase 的強制加密（建議）**：確認網站與 db-migrate 都正常之後，到 Supabase 的專案 → **Database** → **Settings** → **SSL Configuration**，打開 **Enforce SSL on incoming connections**，之後資料庫拒絕所有沒加密的連線。打開後再點幾個頁面、手動跑一次 db-migrate 確認。畫面不一樣時以官方說明為準：[SSL Enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)。
- **根憑證 2031-04-26 到期**：要在那之前換成 Supabase 新的根憑證（同一頁的 **Download certificate**），換掉 `src/core/db/supabase-ca.ts`，`src/core/db/__tests__/tls.test.ts` 的指紋與到期日也一起改。沒換的話到期後網站與 db-migrate 都連不上資料庫。

### 網站覺得慢時看資料庫的耗時

Vercel 的專案 → **Logs**，搜尋 `[db]`。網站只記耗時、指令與資料表名稱，不記 SQL 的條件與參數：

- `[db] 建立連線 120ms`：新的執行個體第一次連資料庫（冷啟動）。這個數字很大、又常出現時，慢在連線。
- `[db] 最近 200 個查詢 中位數 4ms p95 15ms 最久 80ms`：送出到收完結果的時間。中位數接近 Vercel 到 Supabase 一個來回的時間時，查詢本身不慢，慢在來回的次數。
- `[db] 慢查詢 select travel_items 共 450ms 送出後 350ms`：超過 300ms 的查詢。「共」比「送出後」大很多時，是在等連線池或同一條連線上的前一個查詢。
- `[db] 等連線池 150ms`：同時的查詢比連線多（`DATABASE_POOL_MAX`，預設 5），常出現時再考慮調高。

## 防機器人與被攻擊時

網址是公開的，難免有機器人來掃。網站本身不讓搜尋引擎收錄、只能用邀請註冊，登入與註冊有圖形驗證碼與次數限制（見 [架構 › 安全](architecture.md#安全)），再用 Vercel Firewall 在前面擋一層。

下面的介面用語照 2026 年 10 月的 Vercel 文件；畫面不一樣時以連結的官方文件為準。

**1. Vercel Firewall：限制登入、註冊與驗證碼圖片的次數**

Hobby 方案每個專案只能建 1 條 rate limiting 規則（[官方說明：WAF Rate Limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)），所以用 OR 讓同一條規則涵蓋登入、註冊與驗證碼圖片：

1. 到 Vercel → 專案 → 側邊欄的 **Firewall** → 右上角的 **Configure**（有時收在 **⋯** 裡）→ **+ New Rule**（有的介面是 **Add New…** → **Rule**）。
2. 名稱填 `登入與註冊次數限制`。
3. 在 **Configure** 的 **If** 依序加五個條件（每加一個條件都要選它跟上一個條件的關係，[官方說明：Custom Rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)）：
   - **Request Path**、**Equals**、`/login`
   - **AND**：**Method**、**Equals**、`POST`
   - **OR**：**Request Path**、**Equals**、`/register`
   - **AND**：**Method**、**Equals**、`POST`
   - **OR**：**Request Path**、**Equals**、`/api/auth/captcha`

   OR 把條件分成三組、組內用 AND，意思是「POST `/login`」或「POST `/register`」或「`/api/auth/captcha`」（不限方法）。存好後打開規則確認畫面上是三組。
4. **Then** 選 **Rate Limit**（第一次會跳出 **Rate Limiting Pricing** 的說明，按 **Continue**）：計算方式 **Fixed Window**，**Time Window** 填 `60s`，**Request Limit** 填 `20`，key 選 **IP**，超過時的動作選 **Deny**（回 429）。
5. 按 **Save Rule**，再按右上角的 **Review Changes** → **Publish**。規則立刻生效，不用重新部署。

- Request Path 不含 `?` 後面的部分，所以 POST `/register?code=…` 與 GET `/api/auth/captcha?for=login` 都比對得到；一般瀏覽登入頁、註冊頁（GET）不受影響。
- 也算驗證碼圖片：每載入一張就會簽發新的驗證碼 cookie，機器人大量要圖也會被擋下。
- 三者合計、依 IP 計算，一般使用者一分鐘大約能送出 9–10 次（每次送出都會換一張圖）；被擋時等一分鐘就恢復。想先觀察的話，動作可以先選 **Log**，看過流量再改成 **Deny**。
- Hobby 方案的 rate limiting 含 1,000,000 次 allowed requests；計數是各區域分開算的。

**2. 被攻擊時：打開 Attack Mode**

Attack Mode（所有方案都免費，[官方說明：Attack Mode](https://vercel.com/docs/vercel-firewall/attack-mode)）打開後，訪客要先通過瀏覽器的驗證才能進入網站：到 Vercel → 專案 → **Firewall** → **Bot Management**，**Attack Mode** 選 **Enable**；攻擊結束後回到同一個地方選 **Disable**。

- Vercel 平常就會自動擋 DDoS，Attack Mode 只在被針對性攻擊時才開，不要一直開著。
- 自己的 Vercel Cron 會自動放行；不在 Vercel 已知機器人名單裡的請求可能被擋，例如 Twitch 的開台通知、在 GitHub Actions 手動執行的排程。關掉之後到 Twitch 頁按「同步訂閱」確認訂閱狀態，需要的話手動補跑排程（見 [架構 › 排程](architecture.md#排程)）。

**3. 三個帳號都開兩步驟驗證**

Vercel 與 GitHub 是密鑰的正本，Supabase 放著資料庫，帳號被盜就等於外洩。設定完拿到的備用碼（recovery codes）存在安全的地方，手機遺失時要靠它登入。

| 帳號 | 在哪裡開 | 官方說明 |
|---|---|---|
| Vercel | [帳號設定的 Authentication](https://vercel.com/account/settings/authentication#two-factor-authentication) → 打開 Two-factor Authentication 的開關 | [Two-factor Authentication](https://vercel.com/docs/two-factor-authentication) |
| GitHub | 右上角頭像 → **Settings** → **Password and authentication** → **Enable two-factor authentication** | [Configuring two-factor authentication](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication) |
| Supabase | [帳號設定的 Security](https://supabase.com/dashboard/account/security)，用驗證器 App（TOTP） | [Multi-factor authentication](https://supabase.com/docs/guides/platform/multi-factor-authentication) |

## 邀請成員

網站只能用邀請連結註冊。完整的邀請連結只在建立的那一頁看得到，資料庫只存它的雜湊。

1. 用站長帳號登入，點導覽列右上角的人像圖示 →「管理」（`/admin`，只有站長看得到）。
2. 按「建立邀請連結」，選期限（1、7 或 30 天）、可以註冊幾個帳號（1、5 或 10 次）與開放哪些功能（至少一個，之後可以到他的面板再開），需要的話填只有站長看得到的備註，按「建立邀請連結」。
3. 按「複製連結」，用私訊傳給對方。關掉視窗後還可以按「再看一次連結」；重新整理或離開這一頁就沒了，弄丟就再建一個。
4. 對方打開連結，填帳號、密碼（兩次），勾選同意使用聲明（`/terms`），按「建立帳號」後直接登入。新帳號一律是一般成員。
5. 回到「管理」頁看得到新帳號，邀請的「已用」次數加一。點使用者表格的一列打開那個人的面板，下面的操作都在面板裡做。

- **撤銷**：還有效的邀請可以按「撤銷」，之後就不能再用它註冊；已經註冊的帳號不受影響。
- **停用與恢復**：「停用帳號」等於凍結：對方立刻被登出、不能再登入；排程不再用他的 HoYoLAB cookie 簽到、查便箋、發提醒或自動兌換，也不替他自動記固定收支、不寫通知給他。資料、追蹤名單與共用的訂閱都保留。「恢復帳號」後他要重新登入，手機通知也要在通知頁重新開啟。站長不能停用或刪除自己。
- **最後上線**：使用者表格寫出多久以前上線（每小時最多記一次），方便找出很久沒來、可以清掉的帳號。只有站長看得到（使用聲明有寫）。
- **解除鎖定**：連錯密碼被鎖定的帳號，管理頁的「要注意」與他的面板會顯示「鎖定中，到 HH:mm」，按「解除鎖定」只把失敗次數歸零，不改密碼、也不影響停用狀態。
- **重設密碼連結**：成員忘記密碼時，在他的面板按「產生重設密碼連結」→「產生連結」，按「複製連結」用私訊傳給他。他打開連結、輸入兩次新密碼就設好了（不用登入），再用新密碼登入。
  - 連結 1 小時內有效、只能用一次；他設好新密碼後所有裝置上的登入都會失效，手機通知也要重新打開，登入鎖定一起解除。
  - 連結沒有存在資料庫，產生後收不回來：在用掉、過期，或他改了密碼、被停用之前都有效（要讓還沒用的連結失效，可以先停用再恢復他的帳號）。
  - 不能替自己或已停用的帳號產生；站長自己忘記密碼用 `npm run account passwd <帳號>`。
- **刪除帳號**：在他的面板最下面按「刪除帳號與資料」（會先確認）。他建立的邀請、通知、追蹤名單、保留的影片、加密的 API Key 與 HoYoLAB cookie、理財資料會一起刪除；他發起的翻譯留給其他人，但不再連到他。
- **各自的資料**：每個人的資料都是分開的，站長在網站上也看不到成員的資料；只有 YouTube 翻好的字幕與旅程共用（見 [模組設定與使用 › 多人使用](modules.md#多人使用)）。

## 帳號管理

```bash
npm run account create          # 建立帳號：第一個是站長，之後的是一般成員；依提示輸入帳號與密碼（密碼不顯示、要輸入兩次）
npm run account passwd <帳號>    # 重設密碼並解除登入鎖定；這個帳號在所有裝置上的登入與手機通知都會失效（成員忘記密碼改用管理頁的重設密碼連結）
npm run account unlock <帳號>    # 只解除登入鎖定（失敗次數歸零），不改密碼；站長自己被鎖住時用這個
npm run account list            # 列出帳號、角色（站長／成員）與是否停用，用 tab 分隔
```

- ⚠️ **連到哪個資料庫**：這個指令不讀 `.env.local`。有環境變數 `DATABASE_URL` 就用它，沒有的話提示貼上連線字串（輸入時不顯示）。每次都先印出連到哪個主機，但不會停下來等你確認：`create`、`passwd` 在輸入帳號密碼前可以按 Ctrl-C 取消。
- **操作正式資料庫**：依提示貼上 Supabase 的 Session pooler（5432）連線字串。不要寫成 `DATABASE_URL=… npm run account …`：連線字串含資料庫密碼，會留在 shell 的歷史紀錄（例如 `~/.zsh_history`、PowerShell 的 PSReadLine 歷史檔）。
- **連線字串不完整時**：缺 port 或資料庫名稱（例如貼上時在主機名稱中間斷行）會直接報錯「連線字串不完整，可能複製時中間斷行了」。重新複製一次，結尾應該是 `:5432/postgres`。
- **連不上資料庫時**：會用中文說明原因（主機拒絕連線、找不到主機、密碼錯誤、連線逾時等）；訊息不會顯示連線字串或密碼。
- **操作本機資料庫**：本機的連線字串沒有機密，可以寫在指令前面：
  - Mac／Linux：`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres npm run account create`
  - Windows PowerShell：`$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres"; npm run account create`。這個值會留在同一個視窗，之後的 `npm run account` 也會用它，用完執行 `Remove-Item Env:DATABASE_URL`。
- **不是互動終端機時**（例如接管線或在腳本裡執行）：沒有 `DATABASE_URL` 會直接報錯，要先設定環境變數。
- **帳號規則**：3–32 個字元，只能用英文小寫、數字、`_`、`.`、`-`，大寫會存成小寫。
- **密碼規則**：8–256 個字元，要同時有英文大寫與小寫（網站與這個指令都一樣）。指令裡的密碼只能在提示出現後輸入，不能寫在命令列。
- **為什麼只能用邀請註冊**：網址是公開的，開放註冊會被灌帳號或被搶走帳號名稱。所以第一個帳號在自己電腦上建立，其他人要有站長的邀請連結；原始碼與部署設定裡都沒有密碼。
- **在網站上**：人像圖示 →「帳號設定」（`/account`）可以改密碼（這台裝置保持登入，其他裝置都會被登出）與刪除帳號（要再輸入密碼並確認）。登出在人像選單，帳號頁也有「登出這台裝置」。登入狀態保留 30 天。
- **登出其他裝置**：帳號頁上方的「登出其他裝置」，再輸入一次目前的密碼。這台裝置保持登入，其他裝置（包括被別人拿走的登入 cookie）都要重新登入，其他手機的通知也要再打開。懷疑密碼也外洩了就直接改密碼（一樣會登出其他裝置）。
- **登入被鎖住**：同一個帳號連錯 5 次鎖 15 分鐘，之後每連錯 5 次鎖 30、60 分鐘；畫面一律只顯示「帳號或密碼錯誤」，不透露帳號是否存在或被鎖。
  - 成員被鎖住：站長在「管理」頁按「解除鎖定」（見 [邀請成員](#邀請成員)）。
  - 站長自己被鎖住（進不了管理頁）：在電腦上執行 `npm run account unlock <帳號>`；忘記密碼才用 `passwd`。
  - 有人一直故意猜某個帳號時，可以在 Vercel Firewall 擋掉那個 IP（見 [防機器人與被攻擊時](#防機器人與被攻擊時)）。
- **忘記密碼**：成員請站長在「管理」頁產生重設密碼連結（見 [邀請成員](#邀請成員)），不用在電腦上連正式資料庫；站長自己用 `npm run account passwd <帳號>`。

## 換成自己的網域

`PUBLIC_BASE_URL` 只用在 Twitch EventSub 與 YouTube WebSub 的 callback 網址，通知裡的連結不受影響。所以換網域要做兩件事：換網址，以及讓兩邊的訂閱改送到新網址。

1. **加網域**：到 Vercel → 專案 → Settings → Domains 加入網域，照指示設定 DNS，等到 `https://新網域` 能正常打開。`PUBLIC_BASE_URL` 要用直接提供網站、不會轉址的主機名稱（例如 apex 會轉到 www 時就用 www）：callback 與排程都不會跟著轉址。
2. **先移除 Twitch 主播（還在舊網址時做）**：請每個人記下自己追蹤的主播、頻道與各自的通知開關，然後在 Twitch 頁把主播全部取消追蹤（追蹤那位主播的最後一個人取消時，才會刪掉 Twitch 上的訂閱）。先換網址再移除的話，舊訂閱會留在 Twitch 上繼續送到 vercel.app，造成重複的開台通知。
3. **更新網址**：到 Vercel 把 `PUBLIC_BASE_URL` 改成新網址（例如 `https://hub.example.com`），GitHub Secrets 的 `HUB_URL` 也改成同一個，然後到 Vercel 按 Redeploy。
4. **在新網址登入**：登入 cookie 跟著網域，要重新登入；各模組的提醒方式（提示音、瀏覽器通知）存在瀏覽器裡，也要重新設定。
5. **加回 Twitch 主播**：每個人重新追蹤，新的訂閱會指向新網址。重新設定通知開關，再按「同步訂閱」確認狀態。
6. **YouTube 頻道**，兩種做法：
   - **不動**：`youtube:renew` 會在租約剩不到 2 天時改用新網址續訂，最慢約 3–4 天全部換好（頻道列表上的到期日更新了，就是那個頻道換好了）。在那之前舊訂閱仍然送到 vercel.app，所以不要讓 vercel.app 轉址。
   - **想立刻換**：追蹤這個頻道的每個人都取消追蹤再加回來（最後一個人取消時才會取消舊的訂閱）。通知開關會變回開啟，要再設定一次。
7. **確認手動執行排程**：到 GitHub → Actions → **cron** → Run workflow，log 裡應該是 `HTTP 200`，再到網站的系統狀態頁看那個排程的結果。`HUB_URL` 是會轉址的網址時 log 會印出 `HTTP 307`、`HTTP 308` 這類狀態碼，workflow 失敗、排程沒有執行。
8. **（選用）轉址舊網域**：確認全部換好之後，才在 Vercel 把 vercel.app 轉址到新網域。
