# 本機開發

這頁補充本機開發的細節：README〈快速開始〉指令的注意事項、假伺服器的特殊輸入、怎麼模擬 webhook，以及常用指令與測試。要送 PR 的話，流程與規則見 [參與 AllHub](../.github/CONTRIBUTING.md)。

## 本機環境

照 README 的 [快速開始](../README.md#快速開始本機試用) 建好 `.env.local`，再開三個終端機，分別跑 `db:local`、`mock:external` 與 `dev`。要注意的地方：

- **`DATABASE_POOL_MAX=1`**：PGlite 只有一條真正的連線，多條連線同時查詢偶爾會出錯。
- **`DEV_EXTERNAL_ORIGIN`**：只在開發模式有效。`npm run build && npm start` 會忽略它，請求會送到真的服務。
- **`DEV_CAPTCHA_CODE`**：登入與註冊有圖形驗證碼；本機想固定驗證碼（例如自動測試）時設成 5 個字，例如 `DEV_CAPTCHA_CODE=K7MRX`。只在開發模式有效，production 一定不會生效。
- **`PUBLIC_BASE_URL`**：要指向開發伺服器（預設 `http://localhost:3000`），假的 WebSub hub 才回呼得到。開發伺服器換 port 時要一起改。
- **假伺服器的設定**：下面的變數是假伺服器自己讀的，不讀 `.env.local`，要寫在指令前面，例如 `MOCK_AI_MS_PER_LINE=0 npm run mock:external`。
  - `MOCK_PORT`：改假伺服器的 port（預設 4010）。改了的話，`DEV_EXTERNAL_ORIGIN` 也要跟著改。
  - `MOCK_AI_MS_PER_LINE`：調整假 AI 的回應延遲。
  - `MOCK_TDX_PER_MINUTE`：假 TDX 每分鐘的上限，超過回 429 與 `Retry-After`，平常不擋。改交通的讀取時設成 5（免費會員的上限），重開 `next dev` 清掉快取，看第一次打開會不會讀不到。
- **重設本機資料**：資料存在 `.pglite/`（不進版控）。要重來就停掉 `db:local`、刪掉這個資料夾，再跑一次 `db:migrate` 與 `account create`。
- **播放器**：觀看頁的 YouTube 播放器是瀏覽器直接向 youtube.com 載入的，不經過假伺服器。
- **場景圖**：首頁、系統狀態、操作紀錄、帳號的背景圖是 `public/images/scenes/` 的靜態 SVG，自己畫的。開發時也是真的圖；`public/images/` 要登入才讀得到，直接開網址會被導到登入頁。登入、註冊與重設密碼頁的照片是真的照片（`public/auth-photos/`），不用登入就讀得到，開發時也一樣。
- **圖片**：頭像、縮圖、直播預覽與角色圖的網址會經 `externalAssetUrl()` 改寫到假伺服器，由各模組的 `dev/mock.mjs` 回傳產生的 SVG 佔位圖；正式環境原樣輸出、由瀏覽器向平台的 CDN 載入。YouTube 的影片縮圖補到跟真的縮圖差不多大（約 12 KB）：Chrome 的 LCP 不算每像素資訊量太低的圖，只有幾百 bytes 的佔位圖放大成卡片縮圖會被略過，量到的 LCP 與 next/image 的 LCP 警告會不準；其他模組的大圖（例如 Twitch 的直播預覽）還是幾百 bytes，量 LCP 時要記得這點。星穹鐵道的元素、命途與屬性小圖示是內建的靜態檔（`public/icons/starrail/`），開發時也是真的遊戲圖示，不經過假伺服器。

## 假伺服器的特殊輸入

| 服務 | 輸入 | 結果 |
|---|---|---|
| Twitch | 帳號 `nobody` | 查無此人；其他名稱都會成功 |
| Twitch | 長度相同的兩個帳號 | 假 id 是依帳號長度產生的（`alice` 是 `1035`），所以長度相同的第二個會被當成已經在追蹤 |
| Twitch | 帳號長度是奇數（例如 `alice`、`sakura7`） | 假 Helix 上正在直播，有預覽圖、觀看人數與遊戲封面；長度是偶數的離線，其中 id 是 4 的倍數的（例如 `mika`）有離線橫幅；預覽圖照網址要的大小回應（卡片 640x360、主播詳情 1920x1080） |
| HoYoLAB | 含 `ltoken_v2`、`ltuid_v2` 的 cookie | 連結成功；`ltoken_v2=expired` 會得到「HoYoLAB cookie 已失效…」 |
| HoYoLAB | 開拓月曆 | 跟正式環境一樣，Cookie 少了 `cookie_token_v2` 或 `account_mid_v2` 就回 -100「请先登录」（沒貼 `account_mid_v2` 時網站用 `ltmid_v2` 補上）。六個都貼的假 cookie：`ltoken_v2=v2_mock; ltuid_v2=1; ltmid_v2=mock_mid; cookie_token_v2=v2_mock_ct; account_id_v2=1; account_mid_v2=mock_mid` |
| HoYoLAB | 遊戲頭像（戰績首頁 `index`） | 每個 UID 一張不同的佔位圖（「像」加 UID 的最後兩碼） |
| HoYoLAB | 末日幻影與虛構敘事（`challenge_boss`、`challenge_story`） | 每一層都有三隊（星啟模式）：末日幻影的三隊對上上半、下半與星啟首領（各一張大圖），兩種都有每一隊的增益（圖示、名稱與說明）；混沌回憶沒有圖 |
| HoYoLAB | 異相仲裁（`challenge_peak`） | 一次回三期：本期打完了（王棋是高難度、有增益與金色勳章，騎士三關都三星、第三關快速通關），上期騎士少一顆星，上上期沒打；`ltuid_v2` 以 2 開頭的亞服小號從來沒打過 |
| HoYoLAB | 活動日曆（`get_act_calender`） | 時間跟著現在算：混沌回憶一天半後結束、還沒拿滿（傍晚 6 點後跑 `starrail:stamina` 會發終局提醒），虛構敘事、異相仲裁進行中，末日幻影已拿滿，下一期的混沌回憶還沒開放；活動有雙倍獎勵、登入獎勵、限時挑戰，常駐的沒有結束時間、還沒開始的都不列；角色與光錐各有卡池。`ltuid_v2` 以 2 開頭的亞服小號，混沌回憶與虛構敘事的進度是 0 |
| HoYoLAB | `ltuid_v2` 的數字 | 主要角色的 UID 跟著它變（`ltuid_v2=123456` 是 `900123456`）：換一個數字就是另一個遊戲帳號；別的使用者用同一個數字連結時，會被拒絕（已經被其他使用者連結） |
| HoYoLAB | `ltuid_v2` 以 2 開頭（例如 `ltuid_v2=223456`） | 台港澳服與亞服各有一個角色（亞服的是 4 級的小號），連結時會出現選伺服器的步驟 |
| HoYoLAB | `ltoken_v2=private` | 角色詳情沒有公開（10102） |
| HoYoLAB | 帳號密碼登入 | 帳號密碼隨便填（假伺服器解不開加密）：先出現假的圖形驗證（按「按這裡通過」），接著要 email 驗證碼，填 `123456` 就連結 `ltuid_v2=1` 的帳號（UID 900000001）；每次用 `stoken` 換新都拿到不同的 token，cookie 裡 `stoken=expired` 時換新被拒 |
| HoYoLAB | 角色詳情的遺器副詞條 | 強化次數是固定的：+15 的遺器每件強化 5 次，最多的一條是連結繩的暴擊率 +5；頭部是暴擊率 +2、暴擊傷害 +1、攻擊力 +2；每件都有沒強化過的詞條（不顯示 +N）。等級低於 80 的角色（例如布洛妮婭、丹恆）腳部是 +12，只強化 4 次（暴擊率 +3、暴擊傷害 +1） |
| HoYoLAB（絕區零） | 含 `ltoken_v2`、`ltuid_v2` 的 cookie | 角色查詢只回 `game_biz=nap_global` 的（星穹鐵道的只回 `hkrpg_global`）：台港澳服的 UID 跟著 `ltuid_v2` 變（`ltuid_v2=123456` 是 `1700123456`），以 2 開頭時另外有美服的 6 級小號，連結時會出現選伺服器的步驟；`ltoken_v2=expired` 失效、`ltoken_v2=private` 戰績與代理人沒有公開（10102）。戰績首頁每個欄位都有，遊戲頭像每個 UID 一張（「繩」加 UID 的最後兩碼）。帳號密碼登入跟星穹鐵道同一套 |
| HoYoLAB（絕區零） | 即時便箋、代理人與詳情 | 電量 182/240、刮刮樂未完成、錄影帶店正在營業，每週的項目都有（小號電量 60、錄影帶店待結算、沒有麗都週記）；十個代理人（儀玄的子屬性是玄墨，看得到屬性退回文字；安比少一件驅動光碟），詳情的立繪、音擎與驅動光碟都是佔位圖 |
| HoYoLAB（絕區零） | 每日簽到 | 本月已簽 13 天，簽到後變成 14 天、再簽是今天已簽過（每個 `ltuid_v2` 分開記，重開假伺服器才重來）；這個月每天一格獎勵。手動跑排程：`curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/zzz:checkin` |
| HoYoLAB（絕區零） | 兌換碼 | 兌換的路徑跟星穹鐵道共用、規則一樣（`GIFT` 開頭成功）；社群清單 `/codes?game=nap` 有 `GIFTZZZ2026`、`GIFTLIVESTREAMZZZ`（成功）、`OMEGA`（無效）、`EXPIREDZZZ1`（過期）。手動跑排程：`/api/cron/zzz:redeem`，帳號要先打開自動兌換 |
| HoYoLAB | 兌換碼 | `STARRAILGIFT` 或 `GIFT` 開頭成功（同一個 UID 第二次是已兌換）、`USED` 開頭已兌換、`EXPIRED` 開頭過期、`LEVEL` 開頭等級不足、`RISK` 開頭要求驗證（10035，自動兌換會整批停下），其他無效；同一個 UID 5 秒內再兌換是太頻繁。cookie 要有 `cookie_token_v2`（`account_id_v2` 沒貼時網站用 `ltuid_v2` 補上） |
| HoYoLAB | 社群的兌換碼清單（hoyo-codes 的 `/codes?game=hkrpg`） | 自動兌換讀這份：`GIFTAUTO2026`、`GIFTLIVESTREAM`、`STARRAILGIFT` 第一次會成功（同一個 UID 第二次是已兌換），`OMEGA` 在假伺服器是無效，`EXPIREDCODE1` 過期。手動跑排程：`curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/starrail:redeem`，帳號要先在「帳號設定」打開自動兌換 |
| 天氣 | 氣象署 F-C0032-001 | 時段照現在的台北時間算（從最近的 6 點或 18 點起三段）；帶 `locationName` 只回那個縣市，沒帶（早上的 `weather:rain`）回全部 22 個縣市。每個縣市照名稱固定一種天氣，現在與下一段的降雨機率決定卡片的提醒，見下表 |
| 交通 | 高鐵、台鐵、捷運 | 假 TDX 的時刻表每天 6 點到 23 點多：高鐵每 15 分鐘、台鐵每 20 分鐘、捷運每 6 分鐘一班，明天的日期也有車；金鑰填什麼都可以 |
| 交通 | 選站 | 假台鐵有全部縣市的車站（竹北與新竹、民雄與嘉義分開寫，看得到併組）；假捷運的三個系統分開：`TRTC` 是真實的五條線（淡水信義線有 2026 年通車的 `R01` 廣慈/奉天宮），`NTMC` 是環狀線 `Y` 與三鶯線 `LB`，`TYMC` 是機場線 `A1` 到 `A22`（`A1` 故意寫臺北車站，看得到台與臺算同一站；機場旅館是 `A14a`）。小碧潭、新北投、蘆洲是同一個 LineNo 的支線；其他系統的 `StationOfLine` 回 404 |
| 交通 | 捷運路線 | `/transit?mode=metro&from=BL06&to=R28` 是府中到淡水（轉一次），`from=A12&to=R28` 是跨系統的機場到淡水，`from=BL12&to=R10` 是同一站；文湖線沒有站別時刻表，`from=BR01&to=BR24` 看得到「到站看看板」 |
| 交通 | 票價 | 高鐵台北到左營是真實的票價（標準 1,490、商務 2,440、自由 1,445），其他照站數比例算；台鐵每一班都對得到票價，兩個方向都有，繞遠路的比較貴；`/transit?mode=tra&from=1000&to=0900` 故意對不上，看得到標題的起價；捷運同一個系統才有票價，全票列兩次、還有孩童票，跟真的一樣，`from=A12&to=R28` 看得到不寫票價 |
| 交通 | 捷運總時間 | `S2STravelTime` 跟真的一樣：臺北捷運與環狀線只列一個方向，每段 110 秒、停站 30 秒，第一段沒有停站時間；機場捷運是任兩站的累計時間，直達車另外一組。`from=BL06&to=R28` 寫約幾分鐘，含一次轉乘的 5 分鐘 |
| 交通 | 公車 | 只有路線 307（`/transit?mode=bus&system=Taipei&line=307`），有每站的到站秒數、末班車已過的站與班距 |
| 天氣 | 氣象署 F-D0047-091、Open-Meteo | 一週預報照今天的日期產生 |
| 天氣 | 天氣頁的建議清單 | 氣象署 F-D0047-091 多了體感溫度、相對濕度、露點、舒適度（白天舒適或悶熱、晚上稍有寒意或舒適）、風速、風向與紫外線（紫外線只有白天那一段），F-D0047-089 每小時有體感溫度與相對濕度；Open-Meteo 多了體感溫度、風與陣風、紫外線、日出日落與每小時的濕度、露點、體感與紫外線（中午最強、晚上 0），照 `wind_speed_unit` 回 m/s 或 km/h（跟真的一樣，沒帶時是 km/h） |
| 天氣 | 氣象署 F-D0047-089、Open-Meteo 的 `hourly` | 每小時預報：氣象署只有三天，溫度每小時一筆，降雨機率與天氣 3 小時一段；國外跟一週預報同一個回應，帶當地時區 |
| 手機通知 | 推送服務 `/fcm/send/<id>` | 一律回 201，`id` 結尾是 `gone` 時回 410，網站會刪掉那支手機。瀏覽器的 `pushManager.subscribe` 連不到真的推送服務，本機只能看畫面與伺服器這一半 |
| 旅遊 | Google Maps 短網址 `https://maps.app.goo.gl/mapshortabc` | 假伺服器轉到清水寺的完整網址，名稱與座標自動帶入；`mapshortbroken` 回 500，要手動填名稱 |
| 旅遊 | 匯率（exchange-api 的 jsDelivr 與 Cloudflare 網址） | 分帳的 15 種貨幣都有，數字接近 2026-11 的真實匯率，每天小幅變動（換日期看得出有沒有跟著換）；2024-03-02 以前回 404，網站會改用最新的 |
| 天氣 | 背景圖 | 照現在這一段的天氣描述：臺北市是雷雨、臺中市這類 `dry` 的縣市看得到晴天或多雲；白天或晚上看的是現在這一段的開始時間 |
| 天氣 | 授權碼 `bad` 開頭（`CWA_API_KEY`、`MOENV_API_KEY`） | 回 401，像授權碼打錯 |
| 天氣 | 環境部 aqx_p_432 | 只有臺北市、新北市、桃園市、臺中市、臺南市、高雄市、花蓮縣有測站，每個測站有 PM2.5、PM10、臭氧，AQI 超過 50 的有主要污染物：臺北市有七個測站，最差的是萬華（62）、新北市的汐止維修中（AQI 是空的）、臺中市 104 與臺南市 121 是對敏感族群不健康、高雄市 156 是對所有族群不健康；其他縣市沒有測站 |
| 天氣 | 氣象署 W-C0033-001（警特報） | 時間是現在這個整點起算；帶 `locationName` 只回那個縣市，沒帶回 22 個。臺北市：大雨特報，3 小時後結束（深夜會跨日）。臺南市：最壞情況，海上陸上颱風警報、超大豪雨特報、陸上強風特報、濃霧特報，結束時間都不在今天。其他縣市沒有特報 |
| 股價 | 證交所 `STOCK_DAY_ALL`、櫃買中心 `tpex_mainboard_quotes` | 收盤價照 2026-10-14 的真實回應（例如 `006208` 258.70、`0050` 113.00、`00679B` 25.05），日期是今天之前最近的平日；`00625K`、`00682U`、`00986B`、`2064` 沒有成交（畫面寫股價暫時無法讀取）；另外補了各 120 檔示範股票（上市 `1101`～`1220`、上櫃 `3201`～`3320`），因為網站把不到 100 筆的清單當成讀不到；其他代號是找不到 |
| YouTube | `@nobody` | 查無頻道；其他 `@帳號` 都會成功，hub 約 0.5 秒後回呼確認訂閱 |
| 星穹鐵道 | 躍遷紀錄 | 角色活動已墊 23 抽、五星分成兩頁，光錐活動已墊 18 抽，常駐與新手各有紀錄，聯動沒有；cookie 沒有 `cookie_token_v2` 時登入回 -100 |
| YouTube | 頻道的 RSS feed | 每個頻道都有三支一般影片：3 小時前的 MV（影片 id `newmv` 開頭）、30 小時前與 5 天前各一支，追蹤時會補進影片清單（別人已經追蹤的頻道只補超過 24 小時的）；另有 1 小時前與 2 天前的兩支 Shorts（影片 id `short` 開頭，連結是 `/shorts/`），不會列進清單，`youtube:cleanup` 也是讀這份 RSS 找 Shorts |
| YouTube | `@noavatar` 開頭（例如 `@noavatar_studio`） | 頻道頁沒有頭像，畫面退回文字頭像 |
| YouTube | 觀看頁的字幕網址 | 跟真的一樣帶 `exp=xpo…`、下載回空內容，翻譯一律走第二個來源（InnerTube 的 `youtubei/v1/player`） |
| YouTube | 影片 id `botcheck001` | 觀看頁回機器人驗證、第二個來源讀得到字幕：翻譯照常 |
| YouTube | 影片 id `blocked0001` | 兩個來源都被擋：翻譯時請使用者上傳字幕檔 |
| YouTube | 影片 id 開頭 `nothumb`（例如 `nothumb0001`） | 縮圖回 404，畫面退回圖示 |
| YouTube | 影片 id 開頭 `nocaptions`（例如 `nocaptions1`） | 沒有任何字幕，可以試上傳字幕檔 |
| YouTube | 影片 id 開頭 `syncsubs`（例如 `syncsubs001`） | 40 句長短不一的韓文字幕（從 1 秒開始），句子之間有剛好相連、40～200ms 的短空檔與 2 秒的長空檔，也有很長的句子：用來看字幕同步、換句與長句換行 |
| YouTube | 影片 id 開頭 `short`（例如 `short000001`） | Shorts：`/shorts/<id>` 回 200。用下面的推送送這種 id，網站確認是 Shorts 後會刪掉、不通知（伺服器 log 記一行「確認是 Shorts，刪除推送的影片」與影片 id）；直接寫進資料庫、RSS 裡沒有的這種影片，`youtube:cleanup` 會逐支確認後刪掉；其他影片 id 的 `/shorts/<id>` 會 303 轉到 `/watch?v=` |
| YouTube | 其他影片 id | 有 8 句韓文字幕 |
| YouTube | oEmbed（沒追蹤的影片的標題與頻道） | 標題是「模擬影片標題 <影片 id>」，頻道是「模擬頻道」：觀看頁的標題、已保留的影片看得出有沒有對應到正確的影片 |
| AI | 任何 API Key | 內建的 8 句假字幕有固定譯文，其他句子回「〔中〕原文」。每批等 0.4 秒加每句 0.08 秒；`MOCK_AI_MS_PER_LINE=0` 不等 |
| AI | 含 `bad` 的 API Key | 翻譯時得到「… API Key 無效或沒有權限…」：只顯示給用這把 Key 的人，共用的翻譯不會標成失敗 |

影片 id 一定要剛好 11 碼（英數字、`_`、`-`），不然觀看頁會找不到影片。

天氣卡片的提醒照假氣象署的現在與下一段（跟幾點看無關）。截圖時三種提醒用臺北市、高雄市、臺中市，看最擠的排版用臺南市：

| 提醒 | 縣市（現在、下一段的降雨機率） |
|---|---|
| 記得帶傘（`umbrella`） | 臺北市（60%、40%）、新北市（20%、70%）、澎湖縣（70%、60%）、臺東縣（60%、40%）、新竹市與新竹縣（20%、70%） |
| 帶把折傘（`maybe`） | 高雄市、基隆市、桃園市、雲林縣、嘉義市、嘉義縣、宜蘭縣、金門縣（40%、10%） |
| 不用帶傘（`dry`） | 臺中市、苗栗縣、彰化縣、南投縣、屏東縣、花蓮縣、連江縣（10%、20%） |
| 最壞情況（記得帶傘） | 臺南市（100%、90%）：天氣描述 11 個字（「多雲時晴午後短暫雷陣雨」）、舒適度 7 個字（「稍有寒意至舒適」），空氣品質是對敏感族群不健康（121），用來看卡片最擠時的排版 |

手動跑排程：`curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/weather:rain`（警特報是 `weather:warnings`，提醒與倒數是 `reminders:daily`）。選了「記得帶傘」那一組縣市、開著下雨通知的人會收到「記得帶傘」；同一天（台北時間）再跑一次不會重寄，要再試一次就刪掉 `core_rate_limits` 裡 scope 是 `weather:rain` 的列（警特報是 `weather:warning`，一天從台北 6 點算起；提醒與倒數是 `reminders:due`）。

## 模擬開台通知與新影片推送

先在網站上加好主播或頻道，再用 `.env.local` 裡的密鑰簽章後送出。頻道 id 可以在 YouTube 頁左側的「訂閱內容」點頻道，從選單裡「在 YouTube 開啟頻道」的連結找到。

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

- **回應**：兩個端點都回 204。
  - YouTube 簽章不符時也回 204，只在伺服器 log 記一筆「忽略簽章不符的 WebSub 推送」。
  - 看不到通知時，先檢查伺服器 log。
- **Twitch 的限制**：時間戳要在 10 分鐘內。
- **YouTube 的限制**：`published` 要在 24 小時內；同一個影片 id 只算第一次，重送時要換一個 id。

## 指令

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發模式 |
| `npm run build` / `npm start` | 正式建置與啟動 |
| `npm test` / `npm run test:watch` | 單元與整合測試（不需要資料庫） |
| `npm run lint` | ESLint |
| `npm run typecheck` | 型別檢查，用 TypeScript 7 的 `tsc`（要先 build；增量資訊寫在 `.next/cache/tsconfig.tsbuildinfo`）；`npx tsc6` 是 6.0 |
| `npm run db:generate` | 改了資料表後產生 migration（一個版本一個，同一版再改就刪掉重新產生；見 [部署 › 之後的部署](deploy.md#之後的部署)） |
| `npm run db:migrate` | 套用 migration（讀 `.env.local` 的 `DATABASE_URL`） |
| `npm run db:studio` | 瀏覽資料庫 |
| `npm run db:local` | 本機 PGlite 資料庫（port 5433） |
| `npm run mock:external` | 本機假外部服務（port 4010） |
| `npm run account …` | 帳號管理（見 [帳號管理](deploy.md#帳號管理)） |
| `node --max-old-space-size=4096 src/dev/korean-content.ts extract …`、`build …`、`check` | 整理韓文學習的詞庫：`extract <詞表 txt> <辭典 json 資料夾> <Tatoeba 資料夾> <工作檔> [等級 A|B|C，預設 A]` 讀 repo 外面下載好的原始檔（只讀不執行，不進 repo；詞表要 CP949 的 tab 分隔文字檔，國語院的網站現在只給 xls，在 repo 外用 Python 的 `xlrd` 轉；別的等級已經發出去的詞條不會再對到），`build <工作檔> <中文檔>` 寫進 `src/modules/korean/lib/content/`（詞庫、`ids.lock`、`loaders.ts`），`check` 檢查詞庫、課程、跟讀、TOPIK 與寫作的題目（`lessons.json`、`grammar.json`、`shadowing.json`、`lessons.lock`、`topik.json`、`topik.lock`、`writing.json`、`writing.lock`）的格式、id 與簡體字（寫作另外檢查每個空格剛好一個、範文照原稿紙算的字數在範圍內、用 -다 的文章體、圖表的值跟標籤一樣多）（TOPIK 另外檢查答案在選項裡、選項不重複、韓文欄只有韓文、公告與訊息的標題有中文、第 57、58 題這種自己有短文的題目也有自己的生詞、完整考卷的題號範圍與配分、配分加總 100、插圖的元件），課的念法選項與跟讀句子的念法要是音標形式（測試也跑同一套），`verify-pron <辭典 json 資料夾>` 把課的例詞與題目的念法對韓國語基礎辭典的發音欄位（要 `--max-old-space-size=4096`），`verify-tatoeba <Tatoeba 資料夾>` 核對文法課與跟讀的 Tatoeba 句子與作者跟原始檔一樣，`quiz-export <輸出檔> [課 id 的開頭]` 輸出課的題目與選項（沒有答案與解說）、`content-export <輸出檔> [課 id 的開頭]` 輸出說明、變化表與例句，給另一個 AI 盲審（例如 `grammar-` 只輸出文法課），`shadow-export <輸出檔> pron` 輸出跟讀每句的韓文與中文（沒有念法，讓審的 AI 自己寫念法來對）、`shadow-export <輸出檔> content` 輸出完整的句子、念法、中文與分組，`topik-export <輸出檔> quiz [份數]` 輸出 TOPIK 的題目（一題一筆照 id 排：題型、韓文與中文的題目、選項、對話稿與短文的韓文、看圖題四張圖的說明，沒有答案、解說與中文翻譯，讓審的 AI 自己作答）、`topik-export <輸出檔> content [份數]` 再加上答案、解說、中文翻譯與生詞；給了份數就切成 `<輸出檔>-a.json`、`-b.json`…（同一組的兩題放在同一份），給好幾個 AI 一起審；`writing-export <輸出檔> quiz` 輸出寫作題考生作答前看得到的（51、52 的短文、53 的圖表與方框、54 的說明與問題），`writing-export <輸出檔> content` 是整題（答案、範文、中文、重點與說法）。中文由 AI 轉繁體、另一個 AI 盲審，流程見 `src/modules/korean/CLAUDE.md` |
| `node src/dev/relic-weights.ts` | 星穹鐵道推出新角色後，從 hsr-optimizer 重新產生遺器評分的權重表（`src/modules/starrail/lib/relic-weights.ts`，後面可以接 commit；會連到 GitHub） |

## 測試

- **寫什麼測試**：只留答案來自程式以外的（需求、手算、發生過的 bug、架構規則、資料庫與安全）；照著程式抄答案的（常數、文案、class、內部函式的呼叫）不寫。規則見 `.claude/rules/code-style.md`。
- **`npm test`**：跑 Vitest 單元與整合測試。`vitest.config.mts` 用 `threads`（比預設的 `forks` 快將近一半），固定最多 4 個 worker：平行太多在機器忙時會逾時。
  - 整合測試用記憶體裡的 PGlite（`src/dev/test-db.ts`），不需要資料庫。整輪只建一次快照（`src/dev/test-db-snapshot.ts`，存在 `node_modules/.cache/allhub-test-db/`），同一個檔案共用一個資料庫，每個測試開始前清空資料與序號，約 5 毫秒。
  - 測試裡不能改表結構，下一個測試會受影響；要改的放到自己的檔案。
  - 測試不會對外部服務發請求：`src/dev/vitest-setup.ts` 把全域 `fetch` 換成只能連 localhost／127.0.0.1 的版本，其他目的地直接丟錯，錯誤訊息會說明怎麼換成替身（`fakeFetch` 傳給 `fetchImpl`、`vi.stubGlobal("fetch", …)`、`vi.mock(path, { spy: true })` 要設定回應）。
  - `docs/secrets.md` 產生亂數密鑰的那行指令，測試會實際執行，並用 `core/env.ts` 檢查每個值；改那行時測試也要通過。
  - 共用的測試輔助都在 `src/dev/`，用法見 `.claude/rules/testing.md`：環境變數（跨模組的測試用 `stubAllEnv()`）、測試帳號（`insertTestUsers()` 建站長 alice 與成員 bob）、登入狀態、`next/navigation` 與 ⋮ 選單的替身、假 fetch 與假 localStorage、算繪成 HTML 與取出看得到的字（`markup()`、`textOf()`）、直接呼叫假外部服務的 `mockRequest()`、`next/cache` 的 spy。模組自己的測試 fixture 放在模組的 `dev/`，只有測試能 import。
  - `vi.stubGlobal` 換掉的全域（`fetch`、`localStorage`、`window`…）每個測試前自動還原（`vitest.config.mts` 的 `unstubGlobals`），測試不用自己還原；環境變數不自動還原。每個測試開始時 `DEV_EXTERNAL_ORIGIN` 是空的，本機 shell 設了假伺服器也不影響測試。
- **規則檢查**：`src/__tests__/architecture.test.ts` 與 `src/__tests__/cache-rules.test.ts` 檢查架構與快取規則（見 [架構](architecture.md)），包括 `process.env` 只出現在允許的地方、Server Action 先確認登入、模組 id 一致。`src/modules/__tests__/cron.test.ts` 檢查 `vercel.json` 是每個 UTC 小時一條、每個排程都在 `info.ts` 寫了時段，`src/__tests__/account-deletion.integration.test.ts` 從資料庫的外鍵檢查刪除帳號時每張表都刪乾淨。
- **套件與漏洞**：全部用最新版，`npm audit`（含開發工具）要是 0。TypeScript 照官方的共存做法裝兩個：`typescript` 指向 `@typescript/typescript6`（6.0 的 API，Next 的建置、typescript-eslint 與架構測試要用），`@typescript/native` 是 7.0 的 `tsc`；等 7.x 有 API、typescript-eslint 支援後再只留一個。`package.json` 的 `overrides` 把 drizzle-kit 帶的舊 esbuild、lint 工具帶的 minimatch 10 與 ESLint 帶的 cross-spawn 7 換成修過漏洞的版本，上游更新後拿掉，拿掉前先跑 `npm audit`。ESLint 10 的 react、import、jsx-a11y 外掛還沒宣告支援，安裝時的 peer 警告可以忽略。
- **CI 的順序**：`ci.yml` 的測試分成三份（`vitest run --shard=1/3` 這樣），跟 lint → build → typecheck 全部同時跑，各自最多 15 分鐘（公開 repo 的 Actions 不計分鐘，上限只是避免卡住的工作掛很久）。`typecheck` 要用 build 產生的 `.next/types`，所以本機也要先 build。
- **在瀏覽器裡測試**：一律用 `next dev` 加上 `npm run mock:external` 與 `DEV_EXTERNAL_ORIGIN`。
  - `next start` 會忽略 `DEV_EXTERNAL_ORIGIN`，只能用來測不會對外連線的流程：登入、沒有持股的理財、通知頁、帳號頁。首頁的卡片會讀直播狀態、頻道頭像、即時便箋、股價、天氣與警特報，只有還沒追蹤、沒連結帳號、沒有持股、沒選縣市的使用者才不會對外；新增持股、有持股的投資頁（股價）、`starrail:stamina`、`starrail:redeem`、`weather:rain`、`weather:warnings` 也都會對外。
  - 可見的分頁大約每 10 秒向 `/api/notifications` 輪詢一次（背景分頁每 60 秒），模擬開台或新影片後最多等 10 秒，提示卡片就會出現。同一個瀏覽器開好幾個分頁時，其他分頁用轉來的結果，不一定每個分頁都會送出請求。
- **自動化測試觀看頁**：要先注入假的 `window.YT.Player`，否則瀏覽器會向 youtube.com 載入播放器。細節見 `.claude/rules/testing.md`。
- **自動化點按**：用 Chrome DevTools Protocol 的 `Input.dispatchMouseEvent`（手機用 `Input.dispatchTouchEvent`）模擬真的滑鼠與手指，不要用 `element.click()`：它不經過命中測試、也不發 pointerdown，測不出「按下就把選單收起來」這類問題。
- **自動化的分頁**：用 CDP 的 `Target.createTarget` 開新分頁、再 `Page.bringToFront`，不要用 Chrome 啟動時的 about:blank 分頁：它算是藏起來的分頁，`requestAnimationFrame` 不跑、彈出視窗關閉的事件也收不到。
- **自動化的 Chrome**：啟動時加 `--disable-features=MacAppCodeSignClone`，結束時用 CDP 的 `Browser.close` 正常關閉。Chrome 每次啟動會在暫存資料夾複製一份自己（`code_sign_clone`），每一份都會在 macOS 的「隱私權與安全性 → 區域網路」多一個刪不掉的 Google Chrome，直接結束程序時也不會清掉，跑多了會佔掉好幾 GB。
- **測試腳本直接查本機資料庫時**：PGlite 只有一條真正的連線，腳本的查詢跟網站的查詢同時送出偶爾會混在一起（例如 `bind message supplies 1 parameters`）。等頁面載入完、網站閒下來再查，出錯就重試。
