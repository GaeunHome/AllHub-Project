# 密鑰管理

這頁說明每個密鑰是什麼、去哪裡拿、要貼到哪裡，以及更換的步驟與影響。第一次部署的完整流程見 [部署](deploy.md)。

正式環境的值只放在 Vercel 的環境變數與 GitHub Secrets，全部在網頁上設定，電腦上不保存；三個帳號都要開兩步驟驗證（見 [部署 › 防機器人與被攻擊時](deploy.md#防機器人與被攻擊時)）。本機開發的設定在 `.env.local`，說明見 `.env.example`。

## 產生亂數密鑰

在終端機執行下面這一行，macOS／Linux 的 zsh、bash 與 Windows PowerShell 都能直接貼上：

```bash
node -e "for(const[n,f]of[['SESSION_SECRET','base64'],['ENCRYPTION_KEY','base64'],['CRON_SECRET','hex'],['TWITCH_EVENTSUB_SECRET','hex'],['YOUTUBE_WEBSUB_SECRET','hex']])console.log(n+'='+require('crypto').randomBytes(32).toString(f))"
```

會印出五行 `名稱=值`，可以整段貼進 Vercel，每次執行都是新的值，長度都符合網站的檢查。貼到 Vercel（`CRON_SECRET` 還要貼到 GitHub Secrets）之後關掉終端機視窗或清除畫面，不用另外存檔。

## 每個值是什麼、貼到哪裡

除了註明的，都只貼到 Vercel 的環境變數。

| 名稱 | 是什麼、去哪裡拿 |
|---|---|
| `DATABASE_URL` | Supabase → **Connect** → **Transaction pooler**（port 6543）的連線字串，填入資料庫密碼 |
| `MIGRATION_DATABASE_URL` | Supabase → **Connect** → **Session pooler**（port 5432）的連線字串。貼到 GitHub Secrets（db-migrate 用），`npm run account` 提示時也貼這個 |
| `SESSION_SECRET` | 登入 cookie 的簽章密鑰，也用來替 IP 雜湊加料、衍生驗證碼與重設密碼連結的金鑰 |
| `ENCRYPTION_KEY` | 加密 HoYoLAB cookie 與 AI API Key 的金鑰（不要勾 Sensitive，見〈填到 Vercel〉） |
| `ENCRYPTION_KEY_PREVIOUS` | 選填，只在更換 `ENCRYPTION_KEY` 的期間放舊金鑰，多把用逗號分隔 |
| `CRON_SECRET` | 排程端點的密鑰，Vercel Cron 呼叫時會自動帶上。GitHub Secrets 也要一個一樣的 |
| `PUBLIC_BASE_URL` | 網站網址，例如 `https://allhub-project.vercel.app`；GitHub Secrets 的 `HUB_URL` 填同一個 |
| `TWITCH_CLIENT_ID`、`TWITCH_CLIENT_SECRET` | Twitch 開發者後台（見 [模組設定與使用](modules.md#twitch)） |
| `TWITCH_EVENTSUB_SECRET`、`YOUTUBE_WEBSUB_SECRET` | 兩個 webhook 的簽章密鑰 |
| `CWA_API_KEY`、`MOENV_API_KEY` | 選填，天氣的授權碼（見〈天氣的授權碼〉）；沒填氣象署的時天氣卡片說明要設定、不發下雨與警特報提醒，沒填環境部的不顯示空氣品質 |
| `TDX_CLIENT_ID`、`TDX_CLIENT_SECRET` | 選填，交通的金鑰（見〈交通的金鑰〉）；沒填時交通頁只有說明 |
| `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY` | 選填，手機通知的金鑰（見〈手機通知的金鑰〉）；沒填時不顯示手機通知 |

`SESSION_SECRET`、`ENCRYPTION_KEY`、`CRON_SECRET` 與兩個 webhook 的密鑰都用上面的指令產生。AI API Key 與 HoYoLAB cookie 不是環境變數，在網站上填，加密後存在資料庫。

## 天氣的授權碼

兩個都免費，申請只要電子郵件。拿到後貼到 Vercel 的環境變數，重新部署就會出現在天氣卡片。

**中央氣象署（`CWA_API_KEY`：預報、降雨機率、下雨提醒與天氣警特報）**

1. 打開 [氣象會員登入](https://opendata.cwa.gov.tw/userLogin)，還沒有帳號就按「加入會員」，填電子郵件與密碼，到信箱點確認信。
2. 登入後打開 [取得授權碼](https://opendata.cwa.gov.tw/user/authkey)，按「取得授權碼」，`CWA-` 開頭的那串就是。外洩時同一頁可以按「更新授權碼」換一個。

**環境部（`MOENV_API_KEY`：空氣品質）**

1. 打開 [會員註冊](https://data.moenv.gov.tw/api-term)，同意 API 介接服務條款，填電子郵件等資料完成註冊。
2. 平臺寄來的信裡就是 API 金鑰；之後要再看金鑰或重新申請，到 [會員登入](https://data.moenv.gov.tw/login)。
3. **金鑰一年到期**：到期後空氣品質會一直寫「暫時無法讀取」（天氣照常）。到會員登入重新申請一把，換掉 Vercel 的 `MOENV_API_KEY` 再重新部署；申請時就在行事曆記下到期日。

步驟照兩個平臺 2026 年 10 月的說明，按鈕名稱不一樣時找「授權碼」「API 金鑰」或「會員」。兩個平臺的資料都要標示出處，天氣卡片下面有寫。

## 交通的金鑰

交通頁的高鐵、台鐵、捷運與公車都來自交通部的 TDX（運輸資料流通服務），免費會員就夠用。

1. 打開 [會員註冊](https://tdx.transportdata.tw/register) 完成註冊，到信箱點確認信。
2. 登入後打開 [API 金鑰](https://tdx.transportdata.tw/user/dataservice/key) 建立一組金鑰，**Client Id** 貼到 `TDX_CLIENT_ID`、**Client Secret** 貼到 `TDX_CLIENT_SECRET`。
3. 貼到 Vercel 的環境變數，重新部署就會出現。

- **額度**：免費會員一個月 3 點（大約一天 100～150 次），每把金鑰每分鐘只有 5 次。網站用快取省著用，次數用完時等到下一分鐘；用量在 TDX 的會員中心看。
- **系統狀態頁寫「TDX 拒絕金鑰（401）」**：是 Secret 不對，不是網站在海外被擋。重新複製貼到 Vercel（不要帶引號或空白），一定要再按 Redeploy。
- 步驟照 2026 年 11 月的說明，按鈕名稱不一樣時找「API 金鑰」或「資料服務」。

## 手機通知的金鑰

網站關著也要收到通知才需要這組金鑰，不用的話可以跳過。

1. 在專案資料夾執行 `npx web-push generate-vapid-keys`，畫面上會出現兩個值。
2. 到 Vercel 的環境變數新增 `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`，各貼一個值，按 **Redeploy**。

通知頁出現「手機通知」就是設定好了。

## 填到 Vercel

- 匯入專案時展開 **Environment Variables**，可以把整段 `名稱=值` 一次貼上；之後到專案 → **Settings** → **Environment Variables** 新增或修改。
- 每個變數的 Environments 只勾 **Production**（PR 的 Preview 部署不需要密鑰），匯入時一次貼上的也到這裡確認一次。
- **Sensitive** 勾了之後連自己都看不到原文。`ENCRYPTION_KEY` **不要**勾：換金鑰時要把舊值複製到 `ENCRYPTION_KEY_PREVIOUS`，看不到就搬不了，已加密的資料會解不開。其他的可以勾（忘了可以從原服務重拿，或[換新](#其他密鑰換新)）。
- **要重新部署才生效**：改完到 **Deployments** → 最新的部署 → **Redeploy**。

## 填到 GitHub Secrets

GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**，填 `MIGRATION_DATABASE_URL`、`CRON_SECRET` 與 `HUB_URL`（每個填什麼見 [部署 › 3. GitHub Secrets](deploy.md#3-github-secrets填三個)）。

- 平常的排程由 Vercel Cron 呼叫，`CRON_SECRET`、`HUB_URL` 只給手動執行排程用（例如補跑、換金鑰後立刻重新加密）。
- 存好後也看不到原文，要改就整個重新填。

## 常見錯誤

- **兩個連線字串放反**：`DATABASE_URL` 要用 Transaction pooler（6543），`MIGRATION_DATABASE_URL` 要用 Session pooler（5432）。
- **用了 Direct connection**：主機是 `db.<專案>.supabase.co` 的是 Direct connection（IPv6），GitHub Actions 只有 IPv4 連不到，`MIGRATION_DATABASE_URL` 要改用 Session pooler。
- **連線字串格式不對**：要用 `postgresql://` 開頭。密碼裡的 `@`、`#`、`?`、`/`、`:`、`$` 等特殊字元要先做百分比編碼，例如 `@` 寫成 `%40`。
- **不用加 `sslmode`**：照 Supabase 給的貼上就好，網址裡的 `sslmode` 會被忽略（見 [部署 › 資料庫連線的加密](deploy.md#資料庫連線的加密)）。
- **混進奇怪的字元**：這些值都只有英數與半形符號，出現全形符號、中文或前後的空白、換行，多半是複製時多帶了。網站只會自動去掉 Twitch、天氣與交通金鑰前後的空白，其他的要自己刪掉。
- **`PUBLIC_BASE_URL` 的寫法**：`https://` 開頭，結尾不要 `/`。GitHub 的 `HUB_URL` 也一樣。
- **長度不對**：網站用到時會檢查，不符合會報錯（訊息只列名稱與原因，不含值），用上面的指令產生的都符合。`SESSION_SECRET` 至少 32 個字元；`ENCRYPTION_KEY` 與 `ENCRYPTION_KEY_PREVIOUS` 的每一把都是 32 bytes 的 base64（44 個字元）；`CRON_SECRET` 至少 16 個字元；`TWITCH_EVENTSUB_SECRET` 10–100 個字元、`YOUTUBE_WEBSUB_SECRET` 16–199 個字元（兩邊平台的規定）。

## 更換 `ENCRYPTION_KEY`

HoYoLAB cookie 與 AI API Key 是用 `ENCRYPTION_KEY` 加密的。密文會記下是用哪一把金鑰加密，所以換金鑰時舊資料不會馬上失效。

1. **保留舊金鑰**：在 Vercel 把目前 `ENCRYPTION_KEY` 的值複製到 `ENCRYPTION_KEY_PREVIOUS`（沒有就新增；原本就有值的話，把這把加在最前面，用逗號分隔）。看不到舊值（例如勾了 Sensitive）就沒辦法保留，換了之後要重新連結 HoYoLAB 帳號、重新填 API Key。
2. **設新金鑰**：把 `ENCRYPTION_KEY` 改成新的值（用[上面的指令](#產生亂數密鑰)產生，取 `ENCRYPTION_KEY=` 後面那一段）。
3. **重新部署**：之後新存的資料用新金鑰加密，舊資料靠 `ENCRYPTION_KEY_PREVIOUS` 照常解開。
4. **把舊資料改用新金鑰加密**：等每天的 `starrail:reencrypt`、`zzz:reencrypt` 與 `youtube:reencrypt`，或手動執行：GitHub repo → **Actions** → **cron** → **Run workflow**，task 分別填這三個，到網站的系統狀態頁看結果。
5. **確認換好**：再手動執行一次這三個排程，每個的結果都是「…重新加密 0 筆」或「…重新加密 0 把」而且沒有「失敗」，或是「沒有連結的帳號」「沒有設定 API Key」。
6. **移除舊金鑰**：到 Vercel 刪掉 `ENCRYPTION_KEY_PREVIOUS`，再重新部署。

- **出現「N 筆失敗」或「N 把失敗」**：那幾筆用的金鑰已經不在 `ENCRYPTION_KEY` 與 `ENCRYPTION_KEY_PREVIOUS` 裡。把那把金鑰加回 `ENCRYPTION_KEY_PREVIOUS`（其他還要用的舊金鑰也保留），重新部署，再跑一次重新加密；找不回來的話就重新連結 HoYoLAB 帳號、重新填 API Key。
- **換了金鑰卻沒有 `ENCRYPTION_KEY_PREVIOUS`**：舊資料會解不開，畫面上會提示。把舊金鑰放回去並重新部署就能恢復。

## 其他密鑰換新

用[上面的指令](#產生亂數密鑰)產生新值，到 Vercel 改掉（`CRON_SECRET` 也要改 GitHub Secrets）；從外部服務取得的，先在原服務換新再貼到 Vercel。換完都要重新部署。

| 密鑰 | 換新的影響 |
|---|---|
| `SESSION_SECRET` | 所有裝置都要重新登入，註冊與邀請碼的嘗試次數重新計算，正在填的表單上的驗證碼也失效（按「換一張」就好）。懷疑 cookie 外洩時換這個；只想登出其他裝置的話，改密碼就好 |
| `CRON_SECRET` | GitHub Secrets 的也要改成同一個值，手動執行排程才不會被拒絕（401）。Vercel 重新部署完成之前排程可能被拒絕，需要的話手動補跑 |
| `TWITCH_EVENTSUB_SECRET` | Twitch 上既有的訂閱一直用建立時的舊密鑰簽章，換掉之後開台、關台通知都會被網站拒絕，「同步訂閱」也看不出問題。要用新密鑰重建訂閱，見下方〈[換 `TWITCH_EVENTSUB_SECRET`](#換-twitch_eventsub_secret)〉 |
| `YOUTUBE_WEBSUB_SECRET` | 舊訂閱的推送會被忽略，要等 `youtube:renew` 在租約剩不到 2 天時用新密鑰續訂才恢復，最多約 3–4 天。想立刻恢復的話，請追蹤這個頻道的每個人都取消追蹤再重新追蹤（最後一個人取消時才會取消舊的訂閱） |
| 資料庫密碼 | 在 Supabase 改密碼後，Vercel 的 `DATABASE_URL` 與 GitHub Secrets 的 `MIGRATION_DATABASE_URL` 都要換新 |
| `TWITCH_CLIENT_SECRET` | 在 Twitch 後台產生新的再貼到 Vercel，不影響既有訂閱 |
| `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY` | 兩把要一起換。舊的訂閱全部失效，每支手機要到通知頁重新開啟 |

把主播或頻道移除再加回時，通知開關會變回開啟；過去的紀錄不受影響。

### 換 `TWITCH_EVENTSUB_SECRET`

主播的訂閱是共用的（同一位主播只訂閱一次），沒有「重建所有訂閱」的工具，所以要讓舊訂閱被刪掉、再用新密鑰建立：

1. **換密鑰**：產生新值，改掉 Vercel 的 `TWITCH_EVENTSUB_SECRET`，重新部署。
2. **大家都取消追蹤**：請每個人（包括站長）到 Twitch 頁把主播全部取消追蹤。最後一個追蹤者取消時，網站才會刪掉 Twitch 上的舊訂閱；站長在網站上看不到成員追蹤了誰，所以要每個人都做。
3. **再重新追蹤**：確認大家都取消之後再各自重新追蹤，第一個追蹤的人會用新密鑰建立訂閱。
4. **收尾**：重新設定通知開關（會變回開啟），再按一次「同步訂閱」確認狀態是「正常」。

- 從重新部署到重建訂閱之前，這些主播的開台通知都會遺失，開台紀錄也不會記下。
- 有人沒有取消追蹤的主播，舊訂閱會一直留著、通知一直被拒絕。Twitch 在失敗太多次後會停用這個訂閱，之後每天的 `twitch:sync` 會用新密鑰重建；但要失敗幾次沒有公開，可能要好幾次直播才會發生，不要只靠這個。
