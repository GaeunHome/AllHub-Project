# 本機開發

這頁補充本機開發的細節：README〈快速開始〉的注意事項、假伺服器的特殊輸入、模擬 webhook、常用指令與測試。要送 PR 的話，流程與規則見 [參與 AllHub](../.github/CONTRIBUTING.md)。

## 本機環境

照 README 的 [快速開始](../README.md#快速開始本機試用) 建好 `.env.local`，再開三個終端機，分別跑 `db:local`、`mock:external` 與 `dev`。要注意的地方：

- **`DATABASE_POOL_MAX=1`**：PGlite 只有一條真正的連線，多條連線同時查詢偶爾會出錯。
- **`DEV_EXTERNAL_ORIGIN`**：只在開發模式有效。`npm run build && npm start` 會忽略它，請求會送到真的服務。
- **`DEV_CAPTCHA_CODE`**：想固定登入與註冊的驗證碼（例如自動測試）時設成 5 個字，例如 `DEV_CAPTCHA_CODE=K7MRX`。只在開發模式有效。
- **`PUBLIC_BASE_URL`**：要指向開發伺服器（預設 `http://localhost:3000`），假的 WebSub hub 才回呼得到；換 port 時一起改。
- **假伺服器的設定**：不讀 `.env.local`，要寫在指令前面，例如 `MOCK_AI_MS_PER_LINE=0 npm run mock:external`。
  - `MOCK_PORT`：假伺服器的 port（預設 4010），改了 `DEV_EXTERNAL_ORIGIN` 也要改。
  - `MOCK_AI_MS_PER_LINE`：假 AI 的回應延遲。
  - `MOCK_TDX_PER_MINUTE`：假 TDX 每分鐘的上限，超過回 429，平常不擋。改交通的讀取時設成 5（免費會員的上限），重開 `next dev` 清掉快取，看第一次打開會不會讀不到。
- **重設本機資料**：資料存在 `.pglite/`。停掉 `db:local`、刪掉這個資料夾，再跑一次 `db:migrate` 與 `account create`。
  - PGlite 從 0.5 升到 0.6 時內建的 PostgreSQL 從 18 換到 19，舊的 `.pglite/` 打不開（`PGlite failed to initialize properly`），要照這樣重設。
- **圖片**：頭像、縮圖、直播預覽與角色圖經 `externalAssetUrl()` 改寫到假伺服器，由各模組的 `dev/mock.mjs` 回傳 SVG 佔位圖。佔位圖只有幾百 bytes，Chrome 的 LCP 不算這種圖，量 LCP 時要記得（YouTube 的影片縮圖補到約 12 KB，量得準）。
- **不經過假伺服器的**：觀看頁的 YouTube 播放器（瀏覽器直接向 youtube.com 載入）；場景圖 `public/images/scenes/`（要登入才讀得到）、登入頁的照片 `public/auth-photos/` 與兩個遊戲的小圖示 `public/icons/starrail/`、`public/icons/zzz/` 都是真的檔。

## 假伺服器的特殊輸入

| 服務 | 輸入 | 結果 |
|---|---|---|
| Twitch | 帳號 `nobody` | 查無此人；其他名稱都會成功 |
| Twitch | 長度相同的兩個帳號 | 假 id 照帳號長度產生（`alice` 是 `1035`），第二個會被當成已經在追蹤 |
| Twitch | 帳號長度是奇數（例如 `alice`） | 正在直播；偶數的離線，id 是 4 的倍數的（例如 `mika`）有離線橫幅 |
| HoYoLAB | 含 `ltoken_v2`、`ltuid_v2` 的 cookie | 連結成功；`ltoken_v2=expired` 是 cookie 失效，`ltoken_v2=private` 是角色詳情沒有公開（10102） |
| HoYoLAB | `ltuid_v2` 的數字 | UID 跟著變（`123456` 是 `900123456`），換數字就是另一個遊戲帳號；別的使用者用同一個數字連結會被拒絕 |
| HoYoLAB | `ltuid_v2` 以 2 開頭（例如 `223456`） | 另有亞服的 4 級小號，連結時要選伺服器；小號的終局進度是 0 |
| HoYoLAB | 開拓月曆、兌換碼 | Cookie 少了 `cookie_token_v2` 或 `account_mid_v2` 回 -100（跟正式環境一樣）。六個都貼的假 cookie：`ltoken_v2=v2_mock; ltuid_v2=1; ltmid_v2=mock_mid; cookie_token_v2=v2_mock_ct; account_id_v2=1; account_mid_v2=mock_mid` |
| HoYoLAB | 帳號密碼登入 | 帳號密碼隨便填，按「按這裡通過」假的圖形驗證，email 驗證碼填 `123456` 就連結 `ltuid_v2=1` 的帳號；cookie 裡 `stoken=expired` 時換新被拒 |
| HoYoLAB | 終局戰績 | 末日幻影與虛構敘事每一層三隊，有首領大圖與增益；異相仲裁本期打完、上期少一顆星、上上期沒打 |
| HoYoLAB | 活動日曆 | 時間跟著現在算：混沌回憶一天半後結束、還沒拿滿（傍晚 6 點後跑 `starrail:stamina` 會發終局提醒） |
| HoYoLAB | 遺器副詞條 | 強化次數固定：+15 的每件強化 5 次；等級低於 80 的角色腳部是 +12 |
| HoYoLAB | 兌換碼 | `STARRAILGIFT` 或 `GIFT` 開頭成功（第二次是已兌換）、`USED` 已兌換、`EXPIRED` 過期、`LEVEL` 等級不足、`RISK` 要求驗證（自動兌換整批停下），其他無效；5 秒內再兌換是太頻繁 |
| HoYoLAB | 社群的兌換碼清單（`/codes?game=hkrpg`） | `GIFTAUTO2026`、`GIFTLIVESTREAM`、`STARRAILGIFT` 成功，`OMEGA` 無效，`EXPIREDCODE1` 過期 |
| 星穹鐵道 | 躍遷紀錄 | 角色活動已墊 23 抽、光錐活動 18 抽，聯動沒有紀錄 |
| 絕區零 | cookie | 角色查詢只回 `game_biz=nap_global` 的（星穹鐵道只回 `hkrpg_global`）；UID 是 `1700` 加 `ltuid_v2`，以 2 開頭時另有美服小號；`expired`、`private`、帳號密碼登入同星穹鐵道 |
| 絕區零 | 便箋、代理人 | 電量 182/240（小號 60）；十個代理人，安比少一件驅動光碟；HoYoWiki 的全身立繪是 900×1420 的佔位圖，星見雅穿造型（對到造型的立繪）、凱撒還沒有百科頁（退回胸像） |
| 絕區零 | 調頻紀錄 | 加密母帶 12、原裝母帶 3、邦布券 5；獨家已墊 23 抽、2.0 那次歪了，常駐目前版本的 S 少列一個 |
| 絕區零 | 每日簽到 | 本月已簽 13 天，簽到後 14 天、再簽是已簽過（重開假伺服器才重來） |
| 絕區零 | 兌換碼 | 規則同星穹鐵道；`/codes?game=nap` 有 `GIFTZZZ2026`、`GIFTLIVESTREAMZZZ`（成功）、`OMEGA`（無效）、`EXPIREDZZZ1`（過期） |
| YouTube | `@nobody` | 查無頻道；其他都會成功，hub 約 0.5 秒後回呼確認訂閱 |
| YouTube | `@noavatar` 開頭 | 頻道沒有頭像 |
| YouTube | 頻道的 RSS | 三支一般影片（最新的是 3 小時前的 `newmv` 開頭）與兩支 Shorts（`short` 開頭），追蹤時一般影片補進清單 |
| YouTube | 影片 id `botcheck001` | 觀看頁回機器人驗證，第二個來源讀得到字幕 |
| YouTube | 影片 id `blocked0001` | 兩個來源都被擋，翻譯時請使用者上傳字幕檔 |
| YouTube | 影片 id 開頭 `nothumb`、`nocaptions` | 縮圖 404；沒有任何字幕 |
| YouTube | 影片 id 開頭 `syncsubs` | 40 句長短與空檔不一的字幕，看同步、換句與長句換行 |
| YouTube | 影片 id 開頭 `short` | Shorts：推送時確認後刪掉、不通知；直接寫進資料庫的由 `youtube:cleanup` 刪掉 |
| YouTube | 其他影片 id | 8 句韓文字幕（觀看頁的字幕網址跟真的一樣回空內容，走第二個來源） |
| YouTube | oEmbed | 標題「模擬影片標題 <影片 id>」，頻道「模擬頻道」 |
| AI | 任何 API Key | 8 句假字幕有固定譯文，其他回「〔中〕原文」；每批等 0.4 秒加每句 0.08 秒 |
| AI | 含 `bad` 的 API Key | 「API Key 無效或沒有權限」，只顯示給用這把 Key 的人 |
| 天氣 | 氣象署 F-C0032-001 | 時段照現在的台北時間算，每個縣市固定一種天氣（見下表） |
| 天氣 | 一週與每小時預報 | 氣象署與 Open-Meteo 都照今天產生，建議清單用到的欄位都有 |
| 天氣 | 背景圖 | 臺北市是雷雨，`dry` 的縣市是晴天或多雲 |
| 天氣 | 授權碼 `bad` 開頭 | 回 401，像授權碼打錯 |
| 天氣 | 空氣品質 | 只有六都與花蓮縣有測站，臺中市 104、臺南市 121、高雄市 156，新北市的汐止維修中 |
| 天氣 | 警特報 | 臺北市大雨特報 3 小時後結束；臺南市是最壞情況（四種特報）；其他縣市沒有 |
| 交通 | 時刻表 | 每天 6 點到 23 點多，高鐵每 15 分、台鐵每 20 分、捷運每 6 分一班；金鑰填什麼都可以 |
| 交通 | 選站 | 台鐵有全部縣市；捷運分 `TRTC`、`NTMC`、`TYMC` 三個系統（`A1` 寫臺北車站，看得到台與臺算同一站） |
| 交通 | 捷運路線 | `/transit?mode=metro&from=BL06&to=R28` 轉一次，`from=A12&to=R28` 跨系統，`from=BR01&to=BR24` 看得到「到站看看板」 |
| 交通 | 票價 | 高鐵台北到左營是真實票價；`/transit?mode=tra&from=1000&to=0900` 對不上，看得到標題的起價；捷運只有同一個系統有票價 |
| 交通 | 捷運總時間 | 每段 110 秒、停站 30 秒；`from=BL06&to=R28` 含一次轉乘 5 分鐘 |
| 交通 | 公車 | 只有路線 307（`/transit?mode=bus&system=Taipei&line=307`） |
| 股價 | 證交所、櫃買中心 | 2026-10-14 的真實收盤價（例如 `0050` 113.00）；`00625K`、`00682U`、`00986B`、`2064` 沒有成交；另外補了示範股票，不到 100 筆會被當成讀不到 |
| 手機通知 | `/fcm/send/<id>` | 回 201，`id` 結尾是 `gone` 時回 410；瀏覽器的訂閱連不到真的推送服務，本機只能看畫面與伺服器這一半 |
| 旅遊 | `https://maps.app.goo.gl/mapshortabc` | 轉到清水寺，名稱與座標自動帶入；`mapshortbroken` 回 500 |
| 旅遊 | 匯率 | 15 種貨幣、每天小幅變動；2024-03-02 以前回 404，網站會改用最新的 |

影片 id 一定要剛好 11 碼（英數字、`_`、`-`），不然觀看頁會找不到影片。

天氣卡片的提醒照假氣象署的現在與下一段（跟幾點看無關）。截圖時三種提醒用臺北市、高雄市、臺中市，看最擠的排版用臺南市：

| 提醒 | 縣市（現在、下一段的降雨機率） |
|---|---|
| 記得帶傘（`umbrella`） | 臺北市（60%、40%）、新北市（20%、70%）、澎湖縣（70%、60%）、臺東縣（60%、40%）、新竹市與新竹縣（20%、70%） |
| 帶把折傘（`maybe`） | 高雄市、基隆市、桃園市、雲林縣、嘉義市、嘉義縣、宜蘭縣、金門縣（40%、10%） |
| 不用帶傘（`dry`） | 臺中市、苗栗縣、彰化縣、南投縣、屏東縣、花蓮縣、連江縣（10%、20%） |
| 最壞情況（記得帶傘） | 臺南市（100%、90%）：天氣描述 11 個字、舒適度 7 個字，空氣品質是對敏感族群不健康（121） |

手動跑排程：`curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/<排程>`，例如 `weather:rain`、`weather:warnings`、`reminders:daily`、`starrail:redeem`、`zzz:checkin`（自動兌換要先在帳號設定打開）。同一天（台北時間）再跑一次不會重寄，要重試就刪掉 `core_rate_limits` 裡那個 scope 的列（`weather:rain`、`weather:warning`、`reminders:due`；警特報的一天從台北 6 點算起）。

## 模擬開台通知與新影片推送

先在網站上加好主播或頻道，再用 `.env.local` 裡的密鑰簽章後送出。頻道 id 在 YouTube 頁左側的「訂閱內容」點頻道，從選單裡「在 YouTube 開啟頻道」的連結找到。

```bash
# Twitch 開台（alice 在假 Twitch 的 id 是 1035）
SECRET=<TWITCH_EVENTSUB_SECRET>
ID=$(uuidgen); TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)
BODY='{"subscription":{"id":"mock","type":"stream.online","status":"enabled"},"event":{"broadcaster_user_id":"1035","broadcaster_user_login":"alice","broadcaster_user_name":"ALICE","type":"live","started_at":"'$TS'"}}'
SIG=$(printf '%s' "$ID$TS$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')
curl -X POST http://localhost:3000/api/twitch/eventsub -H "Content-Type: application/json" \
  -H "Twitch-Eventsub-Message-Id: $ID" -H "Twitch-Eventsub-Message-Timestamp: $TS" \
  -H "Twitch-Eventsub-Message-Type: notification" -H "Twitch-Eventsub-Message-Signature: sha256=$SIG" -d "$BODY"

# YouTube 新影片
SECRET=<YOUTUBE_WEBSUB_SECRET>
CHANNEL=<頻道 id，UC 開頭>
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
BODY='<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom"><entry><yt:videoId>feedtest001</yt:videoId><yt:channelId>'$CHANNEL'</yt:channelId><title>新影片</title><published>'$NOW'</published></entry></feed>'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha1 -hmac "$SECRET" | sed 's/^.* //')
curl -X POST http://localhost:3000/api/youtube/websub -H "Content-Type: application/atom+xml" -H "X-Hub-Signature: sha1=$SIG" -d "$BODY"
```

- 兩個端點都回 204；YouTube 簽章不符時也回 204，只在伺服器 log 記一筆「忽略簽章不符的 WebSub 推送」。看不到通知時先檢查伺服器 log。
- Twitch 的時間戳要在 10 分鐘內。YouTube 的 `published` 要在 24 小時內，同一個影片 id 只算第一次，重送時要換一個 id。

## 指令

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發模式 |
| `npm run build` / `npm start` | 正式建置與啟動 |
| `npm test` / `npm run test:watch` | 單元與整合測試（不需要資料庫） |
| `npm run lint` | ESLint |
| `npm run typecheck` | 型別檢查，用 TypeScript 7 的 `tsc`（要先 build）；`npx tsc6` 是 6.0 |
| `npm run db:generate` | 改了資料表後產生 migration（一個版本一個，見 `.claude/rules/deploy.md`） |
| `npm run db:migrate` | 套用 migration（讀 `.env.local` 的 `DATABASE_URL`） |
| `npm run db:studio` | 瀏覽資料庫 |
| `npm run db:local` | 本機 PGlite 資料庫（port 5433） |
| `npm run mock:external` | 本機假外部服務（port 4010） |
| `npm run account …` | 帳號管理（見 [帳號管理](deploy.md#帳號管理)） |
| `node src/dev/korean-content.ts …` | 整理韓文學習的內容（見下面） |
| `node src/dev/relic-weights.ts` | 星穹鐵道推出新角色後，從 hsr-optimizer 重新產生遺器評分的權重表（`src/modules/starrail/lib/relic-weights.ts`，會連到 GitHub） |

**韓文學習的內容工具**：`node src/dev/korean-content.ts <指令>`，`extract` 與 `verify-pron` 要加 `--max-old-space-size=4096`。內容怎麼寫、怎麼盲審見 `src/modules/korean/CLAUDE.md`。

- `extract <詞表 txt> <辭典 json 資料夾> <Tatoeba 資料夾> <工作檔> [等級 A|B|C，預設 A]`：讀 repo 外面下載好的原始檔（只讀不執行，不進 repo）。詞表要 CP949 的 tab 分隔文字檔，國語院的網站只給 xls，在 repo 外用 Python 的 `xlrd` 轉；別的等級已經發出去的詞條不會再對到。
- `build <工作檔> <中文檔>`：寫進 `src/modules/korean/lib/content/`（詞庫、`ids.lock`、`loaders.ts`）。
- `check`：檢查詞庫、課程、跟讀、TOPIK 與寫作題目的格式、id 與簡體字，念法要是音標形式；TOPIK 另外檢查答案、選項、題號與配分，寫作另外檢查空格、範文字數與文體（測試也跑同一套）。
- `verify-pron <辭典 json 資料夾>`：課的例詞與題目的念法對韓國語基礎辭典的發音欄位。`verify-tatoeba <Tatoeba 資料夾>`：文法課與跟讀的 Tatoeba 句子與作者跟原始檔一樣。
- 給另一個 AI 盲審的輸出（`quiz` 只有考生看得到的，沒有答案；`content` 是整題）：
  - `quiz-export <輸出檔> [課 id 的開頭]`、`content-export <輸出檔> [課 id 的開頭]`：課的題目與選項／說明、變化表與例句（例如 `grammar-` 只輸出文法課）。
  - `shadow-export <輸出檔> pron`（沒有念法，讓審的 AI 自己寫來對）、`shadow-export <輸出檔> content`。
  - `topik-export <輸出檔> quiz|content [份數]`：給了份數就切成 `<輸出檔>-a.json`、`-b.json`…（同一組的兩題放在同一份），給好幾個 AI 一起審。
  - `writing-export <輸出檔> quiz|content`。

## 測試

- **寫什麼測試**：只留答案來自程式以外的（需求、手算、發生過的 bug、架構規則、資料庫與安全），照著程式抄答案的不寫（見 `.claude/rules/code-style.md`）。替身、防護與 `src/dev` 測試輔助的用法見 `.claude/rules/testing.md`。
- **`npm test`**：`vitest.config.mts` 用 `threads`、固定最多 4 個 worker（太多在機器忙時會逾時）。
  - 整合測試用記憶體裡的 PGlite，整輪只建一次快照（存在 `node_modules/.cache/allhub-test-db/`），每個測試開始前清空資料，所以測試裡不能改表結構，要改的放到自己的檔案。
  - 測試不會對外部服務發請求：`src/dev/vitest-setup.ts` 把全域 `fetch` 換成只能連 localhost 的版本，錯誤訊息會說明怎麼換成替身。`vi.stubGlobal` 換掉的全域每個測試前自動還原，環境變數不會。
  - `docs/secrets.md` 產生亂數密鑰的那行指令，測試會實際執行並用 `core/env.ts` 檢查每個值；改那行時測試也要通過。
- **規則檢查**：`src/__tests__/architecture.test.ts`、`cache-rules.test.ts` 檢查架構與快取規則（見 [架構](architecture.md)），`src/modules/__tests__/cron.test.ts` 檢查 `vercel.json` 與排程的時段，`account-deletion.integration.test.ts` 從外鍵檢查刪除帳號時每張表都刪乾淨。
- **CI**：`ci.yml` 的測試分成三份，跟 lint → build → typecheck 全部同時跑，各自最多 15 分鐘。`typecheck` 要用 build 產生的 `.next/types`，本機也要先 build。套件的規則（全部最新版、`npm audit` 是 0、TypeScript 6 與 7 共存、`overrides`）見 `.claude/rules/deploy.md`。
- **在瀏覽器裡測試**：一律用 `next dev` 加上 `npm run mock:external` 與 `DEV_EXTERNAL_ORIGIN`。
  - `next start` 會忽略 `DEV_EXTERNAL_ORIGIN`，只能測不會對外連線的流程：登入、沒有持股的理財、通知頁、帳號頁。首頁的卡片（還沒追蹤、沒連結帳號、沒持股、沒選縣市的使用者除外）、有持股的投資頁與大部分的排程都會對外。
  - 可見的分頁大約每 10 秒輪詢一次通知（背景分頁 60 秒），模擬開台或新影片後最多等 10 秒，提示卡片就會出現。
  - 觀看頁要先注入假的 `window.YT.Player`，否則瀏覽器會向 youtube.com 載入播放器（見 `.claude/rules/testing.md`）。
  - 點按用 Chrome DevTools Protocol 的 `Input.dispatchMouseEvent`（手機用 `Input.dispatchTouchEvent`），不要用 `element.click()`：它不經過命中測試、也不發 pointerdown，測不出「按下就把選單收起來」這類問題。
  - 用 CDP 的 `Target.createTarget` 開新分頁再 `Page.bringToFront`，不要用 Chrome 啟動時的 about:blank 分頁：它算是藏起來的，`requestAnimationFrame` 不跑、彈出視窗關閉的事件也收不到。
  - Chrome 啟動時加 `--disable-features=MacAppCodeSignClone`，結束時用 CDP 的 `Browser.close` 正常關閉：Chrome 每次啟動會在暫存資料夾複製一份自己，每一份都在 macOS 的「隱私權與安全性 → 區域網路」多一個刪不掉的項目，跑多了會佔掉好幾 GB。
  - 腳本直接查本機資料庫時，等頁面載入完、網站閒下來再查，出錯就重試：PGlite 只有一條真正的連線，同時送出的查詢偶爾會混在一起（例如 `bind message supplies 1 parameters`）。
