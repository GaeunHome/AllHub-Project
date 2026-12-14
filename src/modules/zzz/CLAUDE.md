# 絕區零（zzz，HoYoLAB）的注意事項

全站的規則在根目錄的 `CLAUDE.md` 與 `.claude/rules/`（讀寫相關的檔案時自動載入），這裡只寫這個部分自己的。

- 站長的決定：星穹鐵道與絕區零用兩個不同的 HoYoLAB 帳號，所以絕區零是完全獨立的模組（表 `zzz_`、頁面 `/zzz`），自己連結 HoYoLAB 帳號。模組不能互相 import，cookie 的解析、帳號密碼登入（Geetest、email 驗證）、用 `stoken` 換新、DS、錯誤代碼、兌換碼的規則與自動兌換都從 `src/modules/starrail/` 複製過來改；core 不放 HoYoLAB 的程式。改到其中一邊的這些部分時，看另一邊要不要一起改（HoYoverse 改版通常兩邊一起壞）。
- 非官方介面，**尚未用真實帳號驗證**（端點與欄位照 genshin.py、社群工具整理）：
  - 角色查詢 `getUserGameRolesByCookie?game_biz=nap_global`（跟星穹鐵道同一個介面）。伺服器（`lib/roles.ts`）：`prod_gf_us` 美服、`prod_gf_eu` 歐服、`prod_gf_jp` 亞服、`prod_gf_sg` 台港澳服，認不得的用 API 的 `region_name`。
  - 戰績類都在 `sg-act-public-api.hoyolab.com/event/game_record_zzz/api/zzz/`，帶 `server`、`role_id`、DS 與 `x-rpc-*`（`lib/hoyolab.ts` 的 `recordGet()`）：`index`（頭像 `cur_head_icon_url` 與 `stats` 的 `active_days`、`avatar_num`、`buddy_num`、`achievement_count`、`world_level_name`）、`note`（即時便箋，`ZZZNotes`）、`avatar/basic`（代理人清單）、`avatar/info?id_list[]=<id>&need_wiki=true`（一次只問一個代理人）。
  - 簽到 `sg-public-api.hoyolab.com/event/luna/zzz/os/{info,home,sign}`，`act_id=e202406031448091`，標頭 `x-rpc-signgame: zzz`；通知連到的簽到頁網址也是推的。
  - 兌換 `public-operation-nap.hoyoverse.com/common/apicdkey/api/webExchangeCdkeyRisk`（POST JSON，`game_biz=nap_global`，Origin `https://zenless.hoyoverse.com`），社群清單 `hoyo-codes.seria.moe/codes?game=nap`。
  - 解析都在 lib，讀不到的欄位給 null、只記欄位路徑（`logMissing`），畫面寫「—」；認不得的屬性與職業編號另外記一行 log（只有編號）。第一次連結真實帳號時看 log 裡少了哪些欄位。
- 即時便箋（`lib/responses.ts` 的 `parseNote()`）：電量 `energy.progress.current/max`、回滿秒數 `energy.restore`、今日活躍度 `vitality`（x/400）、刮刮樂 `card_sign`（`CardSignDone` 已完成、`CardSignNo` 未完成）、錄影帶店 `vhs_sale.sale_state`（`SaleStateNo` 等待營業、`SaleStateDoing` 正在營業、`SaleStateDone` 待結算）；每週的懸賞委託 `bounty_commission`（x/y 與重置倒數）、麗都週記 `weekly_task`、調查點數 `survey_points` 沒回就不列、不算少了欄位。回滿時間照台北日曆寫「今日 HH:MM 回滿」「明日 HH:MM 回滿」，已滿是「已全部恢復」（`lib/battery.ts`）。畫面的清單在 `web/note-view.ts`：做完的綠色打勾，還要處理的（未完成、等待營業、待結算、沒滿）橘色。
- cookie 失效標記（`cookie_invalid`）照星穹鐵道只由即時便箋決定：頁面在 `after()` 用 `syncCookieFlagAfter()` 寫回（便箋那一塊與首頁卡片），排程（電量、簽到）讀完寫回。戰績首頁、代理人、簽到狀態與獎勵、兌換只在自己那一塊顯示錯誤，不設也不清；讀到登入過期而且有 `stoken` 時一律交給 `refreshLoginAfter()` 換新，不動標記（不然換新被拒會一直重寄通知）。
- 帳號密碼登入（`service/login.ts`）與換新（`service/refresh.ts`）照星穹鐵道：每人每小時 5 次（scope `zzz:login`，跟星穹鐵道的分開算），每一次送到 HoYoverse 的登入或 email 驗證都算；換新一分鐘內只換一次（cooldown scope `zzz:refresh`），同一個 HoYoLAB 帳號的每個角色一起換；排程讀到登入過期用 `readWithRefresh()` 換新再讀一次；換新被拒時標失效並寄一次 `login_expired`。
- 帳號每人一份（`zzz_accounts.user_id`），一個角色一列，UID 全站唯一（別人已經連結的拒絕、整批不寫入）。頁面一次看一個帳號，選擇放在 `?account=<id>`，只從自己的清單挑（`web/account-tabs.ts` 的 `pickAccount()`），代理人詳情頁也一樣。
- 排程（`listAccounts()` 用 `activeOwnerOf(…, "zzz")` 略過停用與被關掉絕區零的人；不同的 HoYoLAB 帳號同時 3 個、開始 180 秒後不開始新的，照星穹鐵道；時段寫在 `info.ts` 的 `crons`，由每個 UTC 小時那一支 `/api/cron/hourly` 照它跑，同一個小時的照 `crons` 的順序一個接一個；電量、簽到、自動兌換收到那次呼叫的 `context`，用 `cronDeadline()` 取自己的上限與共用的較早那個，`cron.ts` 包一層才不會把 `context` 當成 `now` 或時鐘）：
  - `zzz:battery`（UTC 雙數小時，每兩小時一次）：讀便箋、回報 `zzz:note`（cookie 失效不算服務有問題），下一次排程前會到門檻就通知（每 6 分鐘回 1 點，Hobby 只保證在那個小時內，兩次之間最久將近三小時，所以看 30 點；門檻預設上限減 20，帳號設定可改，設得比上限高等於關掉）。先用條件式 update 認領 `last_battery_alert_at`，寄不出去用 `sendOrRelease()` 退回；降到下一次排程前到不了才重設。提醒的狀態只有排程自己讀，寫了不讓帳號的快取失效。
  - `zzz:checkin`（UTC 17 點＝台北 1 點，簽到在台北午夜換日，這個小時沒有別的重的排程；`zzz:reencrypt` 排在它後面）：同一個人同一個 HoYoLAB 帳號只簽一次，回報 `zzz:checkin`，每個擁有者一則通知（全都已簽過不寄），連到簽到頁。簽到不存紀錄，今天簽了沒看 HoYoLAB 的 `info`。
  - `zzz:redeem`（UTC 5 點＝台北 13 點）：照星穹鐵道的自動兌換（`service/auto-redeem.ts`），試過的碼記在 `zzz_redeem_codes`（只記成功、已兌換、過期、無效，跟著帳號刪），回報 `zzz:codes`。
  - `zzz:reencrypt`（UTC 17 點，簽到之後）：每個人的 cookie（含 `stoken`）改用目前的金鑰，停用的人也處理。
- 快取（`service/cached.ts`，都只標 `zzz:accounts`，沒有 external tag）：帳號清單 `db`；即時便箋 `external`（5 分鐘）；簽到狀態 `external`、另外標 `zzz:checkin`（立即簽到與簽到排程讓它失效，帳號的 tag 只在 cookie 失效標記改了時才失效）；戰績首頁、簽到獎勵、代理人清單與單一代理人成功 `hoyolab`、失敗 `external`；自動兌換試過的碼 `db`、另外標 `zzz:redeem-codes`（排程與移除帳號讓它失效）。cookie 在快取函式裡才解密，不進 key 也不進回傳值；代理人 id 在頁面先驗過是 integer 範圍的正整數（`web/agent-id.ts`），不是就 404。
- 手動兌換照星穹鐵道：兌換碼 4–20 個英數字，結果用提示視窗，按完停用約 5 秒，碼與結果都不存，log 只記 retcode；兌換失敗不動 cookie 失效標記，也不讓快取失效。要求驗證時請使用者到 `zenless.hoyoverse.com/redemption`。
- 畫面（站長同意的「直接照大家常用的 App 版面套用」，參考 HoYoLAB 的絕區零戰績、它的手機小工具、Starward、ZZZ Archive、ZZZeroUID 的配置，程式與樣式都自己寫）：
  - 整頁固定深色 `.theme-zzz`（`web/theme.css` 的調色盤只放在 `PageTheme` 上，`web/page-background.css` 換整頁底色 `#1d1f1c` 與很淡的斜紋，固定深色的圖示色與不透明導覽列跟 Twitch、星穹鐵道寫在 `globals.css` 的同一條規則），招牌黃 `#FDDD00` 用在重要的數字與標題的斜條紋，等級色 S `#FF8800`、A `#E12BFA`、B `#14A9FE`。元件的 class 前綴 `zzz-`（`web/zzz.css`）。模組點綴色維持 `violet`（不跟星穹鐵道的金色撞）。
  - 頁面順序：名牌（頭像、暱稱、黃色 Lv、伺服器、UID）→ 黃色統計列（斜的黑線隔開，手機三欄）→ 兩欄（左邊即時便箋：電量最大、電池形狀的長條、回滿時間，下面是清單；右邊每日簽到：本月已簽幾天、每天一格的獎勵（領過的變淡打勾、今天的框起來）與簽到按鈕，再下面兌換碼：輸入框、自動兌換的開關與最近自動兌換的結果）→ 我的代理人（篩選稀有度、屬性、職業；4 比 5 的格子，左上等級字母、右上屬性、下緣 Lv 與意象 M，左邊與下緣是等級色的 L 形框；等級高的在前、同等級 S 在前）→ 帳號設定（電量門檻、移除）→ 新增帳號。
  - 代理人詳情 `/zzz/agents/[agentId]?account=`：標題列（名字、屬性與職業、Lv、意象 ●●○○○○），寬螢幕左邊立繪（`vertical_painting_color` 的底、很淡的大名字）、技能（普通攻擊、閃避、支援技、特殊技、連攜技、核心技，`skill_type` 0、2、6、1、3、5）、音擎（精煉、主屬性與副屬性、音擎效果），右邊代理人屬性、驅動光碟 01–06（主屬性一列有底色，有效的副屬性加粗，強化過的寫 +N）、套裝效果 2 件與 4 件。驅動光碟的評分只有 `equip_plan_info` 帶了評分時才顯示，欄位**還沒確認**。副屬性的 `level` 推定跟星穹鐵道的遺器一樣含初始那一次，強化次數是 `level` 減 1，**尚未用真實帳號確認**。
  - 屬性、職業與數值的小圖示是內建的靜態檔 `public/icons/zzz/`（來源與授權見 `public/icons/LICENSE.md`），對照在 `lib/game-icons.ts`：`element_type` 200 物理、201 火、202 冰、203 電、205 以太，`sub_element_type` 1 烈霜（有圖示）、2 玄墨與 4 凜刃（只有名稱），204、300 這類不確定的不放、畫面退回文字；`avatar_profession` 1 強攻、2 擊破、3 異常、4 支援、5 防護、6 命破。數值照 HoYoLAB 的繁中名稱對圖示（單色，用 CSS mask 跟著字色）。`lib/__tests__/agents.test.ts` 檢查對照到的檔都在、資料夾裡沒有多的檔。
  - 首頁卡片（`compact` 的最後一張）：每個帳號一列，電量大數字、回滿時間、今日活躍度與簽到（本月已簽幾天、簽到按鈕或今天已簽到）；「今天要注意」是 cookie 失效與電量到門檻（`web/home-view.ts`）。
- 假服務（`dev/mock.mjs`）：角色查詢只回 `game_biz=nap_global`；便箋、代理人（十個，`儀玄` 的子屬性是玄墨、看得到退回文字，`安比` 少一件驅動光碟）、詳情、簽到、獎勵、兌換碼清單與所有圖片都有。帳號密碼登入、換新與兌換是兩個遊戲共用的路徑，兩邊的假服務行為一樣、誰先載入誰回應（`src/dev/__tests__/mock-external.test.ts` 檢查兌換的回應一樣），所以兌換碼的規則跟星穹鐵道的一樣（`GIFT` 開頭成功）。
