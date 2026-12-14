# 絕區零（zzz，HoYoLAB）的注意事項

全站的規則在根目錄的 `CLAUDE.md` 與 `.claude/rules/`（讀寫相關的檔案時自動載入），這裡只寫這個部分自己的。

- 站長的決定：星穹鐵道與絕區零用兩個不同的 HoYoLAB 帳號，所以絕區零是完全獨立的模組（表 `zzz_`、頁面 `/zzz`），自己連結 HoYoLAB 帳號。模組不能互相 import，cookie 的解析、帳號密碼登入（Geetest、email 驗證）、用 `stoken` 換新、DS 與錯誤代碼都從 `src/modules/starrail/` 複製過來改；core 不放 HoYoLAB 的程式。改到其中一邊的這些部分時，看另一邊要不要一起改（HoYoverse 改版通常兩邊一起壞）。
- 非官方介面，**尚未用真實帳號驗證**：角色查詢是 `getUserGameRolesByCookie?game_biz=nap_global`（跟星穹鐵道同一個介面），戰績首頁是 `sg-act-public-api.hoyolab.com/event/game_record_zzz/api/zzz/index`（`server`、`role_id`，帶 DS 與 `x-rpc-*`，照星穹鐵道的 `recordGet()`），欄位照 genshin.py 的 `ZZZUserStats`：頭像 `cur_head_icon_url`、`stats` 的 `active_days`、`avatar_num`（代理人）、`buddy_num`（邦布）、`achievement_count`、`world_level_name`（繩網信譽）。解析在 `lib/responses.ts` 的 `parseIndex()`，讀不到的欄位給 null、只記欄位路徑（`logMissing`），畫面寫「—」。第一次連結真實帳號時看 log 裡少了哪些欄位。
- 伺服器（`lib/roles.ts`）：`prod_gf_us` 美服、`prod_gf_eu` 歐服、`prod_gf_jp` 亞服、`prod_gf_sg` 台港澳服，認不得的用 API 的 `region_name`。
- cookie 的鍵跟星穹鐵道一樣，連結只要 `ltoken_v2`、`ltuid_v2`，表單請使用者貼六個；少了的在連結結果的 warning 列出（`lib/cookie.ts` 的 `missingKeysWarning()`：`ltmid_v2` 戰績、`cookie_token_v2` 與 `account_` 開頭的兩個是兌換碼）。`stoken` 放在同一個加密欄位，送給一般介面時 `requestCookie()` 拿掉。
- 帳號密碼登入（`service/login.ts`）與換新（`service/refresh.ts`）照星穹鐵道：每人每小時 5 次（scope `zzz:login`，跟星穹鐵道的分開算），每一次送到 HoYoverse 的登入或 email 驗證都算；頁面讀到登入過期而且有 `stoken` 時在 `after()` 換新（`web/cookie-flag.ts` 的 `refreshLoginAfter()`，一分鐘內只換一次，cooldown scope `zzz:refresh`），換新被拒時標 cookie 失效並寄一次 `login_expired` 通知。`readWithRefresh()` 給之後的排程（簽到）用。
- 帳號每人一份（`zzz_accounts.user_id`），一個角色一列，UID 全站唯一（別人已經連結的拒絕、整批不寫入）。頁面一次看一個帳號，選擇放在 `?account=<id>`，只從自己的清單挑（`web/account-tabs.ts` 的 `pickAccount()`）。
- cookie 失效標記（`cookie_invalid`）目前只由戰績首頁決定（頁面在 `after()` 用 `syncCookieFlagAfter()` 寫回）與換新被拒；之後加了即時便箋或簽到時，照星穹鐵道只讓其中一兩個來源決定，不要每一塊都設（標記會在換頁之間來回跳，每跳一次 `zzz:accounts` 就失效一次）。
- 快取：帳號清單 `cachedAccounts()`（`db`），戰績首頁 `cachedIndex()`（成功 `hoyolab`、失敗 `external`），都只標 `zzz:accounts`，沒有 external tag；cookie 在快取函式裡才解密，不進 key 也不進回傳值。
- 排程：`zzz:reencrypt`（UTC 17:20＝台北 01:20）把每個人的 cookie 改用目前的金鑰，停用的人也處理。
- 假服務（`dev/mock.mjs`）：角色查詢只回 `game_biz=nap_global`（星穹鐵道的只回 `hkrpg_global`，`src/dev/__tests__/mock-external.test.ts` 檢查），帳號密碼登入與換新是兩個遊戲共用的介面，兩邊的假服務行為一樣，誰先載入誰回應。
- 之後要做的（第二階段）：簽到（`luna/zzz/os` 的 `info`、`sign`，`act_id=e202406031448091`，標頭 `x-rpc-signgame: zzz`）、兌換碼（`public-operation-nap.hoyoverse.com` 的 `webExchangeCdkeyRisk`，Origin 是 `zenless.hoyoverse.com`）、社群的兌換碼清單（`hoyo-codes.seria.moe/codes?game=nap`）、即時便箋與代理人，網址先放在 `lib/urls.ts`；首頁卡片與正式的畫面風格要先問站長。
