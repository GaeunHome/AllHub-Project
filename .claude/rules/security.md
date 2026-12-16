---
paths:
  - "src/proxy.ts"
  - "src/app/**"
  - "src/core/auth/**"
  - "src/core/api-route.ts"
  - "src/core/action.ts"
  - "src/core/form.ts"
  - "src/core/same-origin.ts"
  - "src/core/audit/**"
  - "src/core/admin/**"
  - "src/core/crypto.ts"
  - "src/core/db/tls.ts"
  - "src/core/push/**"
  - "src/core/robots.ts"
  - "src/**/web/actions*.ts"
  - "src/**/web/routes/**"
  - "next.config.ts"
---

# 安全

## 登入

- `proxy.ts` 只驗 JWT 簽章與期限（不查資料庫，維持 edge 可用）。**Server Action 與讀資料的元件都要呼叫 `requireSession()`**：Server Action 可被直接 POST，改了密碼或被停用的帳號舊 cookie 簽章仍有效，只有它會比對資料庫的 `session_version` 與 `disabled_at`。`(main)/layout.tsx` 的 `SessionGuard` 讓沒讀資料的頁面也會擋；Route Handler 用 `withSession()`／`withJsonBody()`，沒登入回 401。
- 停用帳號時 `session_version` 加一，並刪掉他所有手機的推播訂閱（站長的決定，版本先加一再刪，外洩的 cookie 不能再登記新手機）。
- `currentSession()` 讀 cookie 之前先 `await navigation()`（開了 `partialPrefetching`，不然每個站內連結的預先抓取都要查資料庫），讀完 cookie、驗 JWT 之前再 `await connection()`（驗期限要讀現在的時間）。不能在 `after()` 裡呼叫登入檢查，要用的使用者 id 在回應前先拿好。
- 最後上線：`currentSession()` 在同一次查詢讀 `last_seen_at`，超過一小時才用 `after()` 條件式寫一次，寫不進去只記 log。
- 換人登入：前一個人的頁面還藏在 Activity 裡，`AuthCard` 的 `discard-hidden-pages.tsx` 發現藏起來的 AppShell 就整頁重新載入。

## 公開的路徑

- 不用登入的只有 `/login`、`/register`、`/reset-password`、`/terms`、`/api/auth/captcha`、`/manifest.webmanifest`、`/sw.js`、`/offline.html`、`public/icons/`、`public/auth-photos/`、`/favicon.ico` 與 `robots.txt`（`proxy.ts` 的 matcher 排除，整段比對）；`public/images/` 要登入。
- 不用登入的 Server Action 只有 `login`、`registerAction`（各自有次數限制與圖形驗證碼）、`resetPasswordAction`（要有站長產生的連結，有次數限制）與 `logout`（只刪自己的 cookie）。
- 外部呼叫的端點不走登入、各自驗證：`/api/twitch/eventsub`（HMAC-SHA256）、`/api/youtube/websub`（GET 要帶跟頻道綁定的 `k`；POST 驗 HMAC-SHA1，不符回 204 但忽略）、`/api/cron/<排程>`（`CRON_SECRET`）。新增這類端點要同步改 `proxy.ts` 的 matcher（後面接 `(?:/|$)`）。webhook 只在真的寫入時才讓快取失效。

## 標頭與圖片

- 瀏覽器快取：不用登入的 `/icons/*`、`/auth-photos/*` 由 `next.config.ts` 的 `headers()` 給一週；要登入的 `/images/*`、`/illustrations/*` 由 `proxy.ts` 在放行時才加 `private` 一週（`next.config.ts` 的 headers 也會套到導回登入頁的轉址）。檔名沒有雜湊，換圖時換檔名。
- 安全標頭在 `next.config.ts` 的 `headers()`（`src/__tests__/security-headers.test.ts` 檢查）：
  - `Referrer-Policy: strict-origin-when-cross-origin`：YouTube 嵌入的播放器沒有 referrer 會拒絕播放，不能改嚴。
  - `Permissions-Policy` 關掉用不到的；麥克風只開 `microphone=(self)`（韓文學習的跟讀要錄音，站長同意的），policy 跟著文件走，不能只開一頁；全螢幕、自動播放、子母畫面是播放器要的。
  - CSP 只放 `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`，不加 `script-src`、`default-src` 與 nonce（nonce 會讓 Cache Components 的靜態外框失效，YouTube 與 Geetest 要載入外部腳本）。設定檔的標頭會蓋掉 route 自己設的，所以自己設了更嚴 CSP 的頭像與驗證碼圖片排除在全站 CSP 之外，新的也加進排除。HSTS 由 Vercel 加。
- 圖片最佳化整個關掉：`images.unoptimized: true`，`/_next/image` 回 404；Vercel 的圖片服務不看這個設定、也在 proxy 之前接走請求，所以 `images.localPatterns` 只放一條對不到任何檔案的路徑（`security-headers.test.ts` 檢查 `public/` 每個檔都對不到）。不然誰都能不登入叫 Vercel 轉換圖、用掉額度。
- 防機器人：`robots.txt` 對所有爬蟲 `Disallow: /`，根版面帶 `NO_INDEX`。Vercel Firewall 規則與 Attack Mode 寫在 `docs/deploy.md`。

## 角色與模組權限

- `core_users.role` 是 `owner`／`member`，一律讀資料庫（cookie 不帶角色）。管理頁的讀取與 Server Action 都呼叫 `requireOwner()`，導覽列不顯示只是表面。
- 模組權限（`core/auth/module-access.ts`）：`core_module_denials` 只記不能用的，預設全部能用、新模組自動開放；站長一律全部能用。邀請連結建立時勾要開放的功能，註冊時跟建立帳號同一個交易寫進去。一般使用者看不到任何權限的文字，沒權限的模組就是不出現。
  - `requireModule(id)`：先 `requireSession()` 再查，不能用時導回首頁、不說原因。Route Handler 用 `canUseModule()` 或 `withSession()` 的 `module`（`architecture.test.ts` 檢查帶自己的模組 id），不能用回 403。不能用的模組跟登入檢查同一次查詢讀到，不跨請求快取。
  - 導覽列、首頁、通知頁的篩選、提醒方式只列能用的（`usableModules()`）；沒權限的模組的舊通知在鈴鐺、未讀數與通知頁也濾掉（資料保留，「全部標為已讀」也不動它們）。
  - 沒權限＝那個模組凍結：資料全部保留，`notify()` 跳過，替他做事的排程用 `activeOwnerOf(…, 模組 id)` 略過；重新加密排程例外。跨模組的檢查在 `src/__tests__/module-access.integration.test.ts`。

## 操作紀錄

- `core_audit_logs`：所有人的登入、登出、註冊與 Server Action（`runAction()` 自動記，不用它的動作自己呼叫 `audit()`），記帳號名稱、IP 原文、功能、操作、對象與結果。站長在 `/admin/logs` 看（每次直接讀）。
- 不記密碼、cookie、API Key、邀請碼與記帳的金額（`ActionScope` 的 `target`、`detail` 不能放）。不存在的帳號不存原文（有人會把密碼打進帳號欄）。
- 登入與註冊失敗誰都能觸發：同一小時同一件事同一個 IP 併成一列算次數，一小時最多 200 列，超過的併進同一列。
- `actor_id` 刻意不設外鍵（帳號刪掉後紀錄要留到保留期，帳號名稱另存一份）。寫入在 `after()` 裡，登入的回應時間才不會洩漏帳號存不存在。

## 驗證碼、邀請與重設密碼

- 圖形驗證碼（`core/auth/captcha.ts`）：字畫成扭曲的 `<path>`，SVG 裡不能有 `<text>` 或字元本身。cookie 只放 nonce、到期時間與兩個 HMAC（一個含答案、一個不含），不放答案。驗證時先讀出並清掉 cookie，先驗不含答案的 HMAC（偽造的不寫資料庫），再用 `claimOnce()` 用掉 nonce（答錯也用掉），最後比對答案。登入在檢查密碼前驗，答錯只算 IP 的次數。
- 邀請：`core_invites` 只存邀請碼的 sha256，完整連結只在建立的回應裡出現一次。用掉一次是條件式 update（沒撤銷、沒過期、次數未滿），跟建立帳號同一個交易，資料庫另有 `used_count <= max_uses` 的檢查。註冊表單有蜜罐欄位、要勾選同意 `/terms`；邀請有效時才說帳號已被使用。
- 重設密碼連結（`core/auth/password-reset.ts`）：站長在管理頁產生（不能替自己或停用的帳號），連結只在這次回應裡出現。token 帶使用者 id、session 版本、到期時間與 HMAC，不存資料庫，1 小時到期。送出時先記一次 IP 的嘗試，再用條件式 update（id、版本、沒停用）寫新密碼並把版本加一，所以只能用一次、所有裝置登出，也刪掉他所有手機的推播訂閱；無效或過期的用 `auditMergedFailure` 併成一列。取捨：連結收不回來，版本變了之前都有效。
- 登出其他裝置：再輸入目前的密碼，`session_version` 加一後重發這台的 cookie，其他手機的推播訂閱跟改密碼一樣刪掉。

## 次數限制

- 註冊、無效邀請碼、重設密碼每個 IP 每小時 10 次，計數存在資料庫（`core_rate_limits`，serverless 的記憶體不共用），IP 用 `SESSION_SECRET` 做 HMAC 後才存。
- 登入依帳號鎖定（連錯 5 次鎖 15 分鐘，之後 30、60 分鐘），先在資料庫占用一次再驗證密碼；錯誤一律「帳號或密碼錯誤」，鎖定中也一樣。依 IP 的登入限制在記憶體（盡力而為）。
- 改密碼、登出其他裝置、刪除帳號要再輸入的密碼共用 `PASSWORD_ATTEMPTS`（依帳號，15 分鐘 5 次）：先 `recordAttempt()` 再驗，同時送很多次或換執行個體也只驗得到 5 次。取捨：偷到 cookie 的人能用掉這 5 次，本人可以請站長產生重設密碼連結。
- 星穹鐵道、絕區零的帳號密碼登入每人每小時 5 次（scope `starrail:login`、`zzz:login`，分開算）：每一次送到 HoYoverse 的登入或 email 驗證都算，欄位不齊、送不出去的不算。

## 憑證與錯誤

- 第三方憑證（HoYoLAB cookie 與 `stoken`、AI API Key）用 `encryptSecret` 加密後才存；HoYoverse 的帳號密碼只在登入那一個請求經過伺服器，不存、不記 log、不進操作紀錄；畫面與 log 不出現原文（AI Key 只顯示前 8 碼，不另外存）。新增加密欄位要加進該模組的 `reencrypt` 排程（`reencryptEach()`）。
- 錯誤訊息可能夾帶憑證或 SQL 參數：對外回應只放摘要，log 用 `logError()` 只記錯誤種類，不記 message（log 會另外存進 `core_logs` 給站長看，一樣不放憑證、網址與回應原文，只記 `[模組]` 開頭的）；寫進資料庫、會顯示在畫面上的狀態也只寫中文摘要（例如訂閱失敗的 `subscriptionFailure()`）。
- `/api/notifications` 的 POST、`/api/push` 檢查同源與 JSON。手機通知的 `endpoint` 只收推送服務的網域（`isPushEndpoint()`），不然等於讓人指定伺服器去 POST 哪裡。

## 資料庫連線

- `core/db/tls.ts` 的 `databaseSsl(連線字串)` 一律算出 `ssl` 選項（網址的 `sslmode=require` 只加密不驗證）：本機 `false`，Supabase 只信任 `supabase-ca.ts` 的根憑證並驗證主機名稱，其他主機 `verify-full`。網站、`drizzle.config.ts`（只有 `dbCredentials` 能帶 `ssl`）與 `src/dev/account.ts` 共用。根憑證 2031-04-26 到期，換法見 `docs/deploy.md`。
