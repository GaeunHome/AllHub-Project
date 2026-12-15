# 帳號（core/auth）的注意事項

- 帳號存在 `core_users`。第一個帳號用 `npm run account create` 建立就是站長（CLI 在 insert 裡判斷資料庫是不是空的）；其他人只能用邀請連結到 `/register` 註冊，一律是成員。註冊時開放的功能已經複製進模組權限，邀請被清掉也不影響。
- CLI：先讀 `DATABASE_URL`，沒有就在終端機提示輸入（不顯示、不留在 shell 歷史），不是 TTY 就報錯，不讀 `.env.local`；連線字串缺 port 或資料庫名稱直接報錯。錯誤訊息依錯誤代碼判斷：drizzle 把資料庫錯誤包成 `DrizzleQueryError`（沒有 code），代碼要往 `cause` 找；連不上時用中文說明並提示檢查主機、port 與密碼，不回顯連線字串。
- 密碼欄位一律用 `PasswordInput`，外面用 `label htmlFor` 對應、不要用 label 包住（裡面有按鈕）。欄位標籤一律看得到，不只靠 placeholder 或圖示（`login-page.test.ts`）。驗證碼圖片網址用 `captchaImageUrl()` 在伺服器算繪時帶時間參數。
- 登入、註冊與重設密碼共用 `auth-card.tsx` 的 `AuthCard`（站長選的照片分割版）。
  - 照片在 `public/auth-photos/`（`public/images/` 要登入才讀得到；這個資料夾在 `proxy.ts` 的 matcher 排除，`proxy.test.ts`、`security-headers.test.ts` 檢查）。授權寫在那個資料夾的 `LICENSE.md`，不能刪；攝影者與授權在寬螢幕寫在照片上、lg 以下寫在表單下面，兩處共用同一份文字（站長要的）。換照片時換檔名，`LICENSE.md` 與 README 的第三方聲明一起改（`auth-card.test.ts`）。
  - 照片是 LCP：外觀看 html 的 `data-theme`，伺服器不知道是哪一張，所以四張都用 `next/image`（`unoptimized`）放進頁面，用 `dark:` 與 `sm:` 決定哪張看得到，加 `fetchPriority="high"`、維持預設的延遲載入。不要改成 `preload` 或 `loading="eager"`（藏起來的也會下載）。開發模式的 LCP 提醒是這個取捨，不用改。
- 設定新密碼（註冊、改密碼、重設、CLI）用 `newPasswordProblem()`：8–256 字、同時有英文大小寫（使用者要的）；`passwordProblem()` 只管長度，登入不檢查強度。
- 重設密碼連結（`password-reset.ts`，規則見 `.claude/rules/security.md`）：站長在管理頁替成員產生，`/reset-password?token=…` 不用登入。不存資料庫，靠 `session_version` 讓用過的連結失效，所以會遞增版本的動作（改密碼、停用、登出其他裝置）也讓還沒用的連結失效。站長不能替自己產生，忘記時用 `npm run account passwd`。
- 解除登入鎖定（`unlockUserAction`）只把 `failed_logins` 歸零、清掉 `locked_until`，不改密碼與停用狀態；站長自己被鎖時用 `npm run account unlock <帳號>`。登入流程不讓快取失效（回應時間不能因帳號存在而不同），所以管理頁用 `listLockedUsers()` 每次直接讀。
- 頭像（`core/avatars.ts`）：`core_users.avatar` 只存 id，範例是 `public/images/avatars/` 的靜態檔（授權在那個資料夾的 `LICENSE.md`，不能刪），上傳的是 `img:<uuid>`。新增範例要同時放圖與改清單（`avatars.test.ts` 檢查一一對應、都是 WebP；不放 SVG：直接開網址時裡面的腳本會在站上執行；授權要允許商用）。認不得的 id 退回文字頭像。
  - 上傳：瀏覽器檢查原始檔最大 5MB（`AVATAR_FILE_MAX_BYTES`），裁切後 `shrinkAvatar()` 壓成 256×256 的 JPEG 才送；伺服器（`saveUploadedAvatar()`）只收開頭是 JPEG 標記、200 KB 以內的（`isJpeg()`、`AVATAR_STORED_MAX_BYTES`）。存在 `core_avatar_images`（每人一列），換照片時 id 跟著換，改用範例時刪掉照片。
  - `GET /api/avatars/<id>`（`avatar-route.ts`）：要登入，`nosniff` 加 `default-src 'none'`（內容是使用者上傳的），同一個網址內容不變所以 `immutable`；出錯回 500，log 只記錯誤種類。
- 暱稱（`nickname.ts`）：帳號名稱不能改，暱稱自己改（NFC、縮空白，最多 20 字用 code point 算，輸入框不設 `maxLength`，清空回到 null）。顯示一律 `displayNameOf()`，登入一律用帳號名稱，站長不能幫別人改。
- 最後上線 `core_users.last_seen_at`：登入檢查讀到超過一小時才在回應後寫一次，所以一小時內寫「1 小時內」。`changePassword()` 只讀密碼雜湊：drizzle 的 `select()` 會列出每個欄位，部署時新程式比 migration 先上線會碰到還不存在的欄位。
- 刪除自己的帳號：要輸入密碼；最後一個未停用的站長不能刪自己（交易裡依 id 鎖住所有站長再判斷）。`src/__tests__/account-deletion.integration.test.ts` 從資料庫約束列出每個指向 `core_users` 的外鍵，確認都是 cascade（只有翻譯的發起人是 set null）；新增依使用者的表要在它的 `seedEverything` 補一筆（寫 SQL，不用 drizzle 的 schema）。
- scrypt 雜湊（`scrypt$N$r$p$salt$hash`，網站與 CLI 共用 `credentials.ts`）：帳號不存在或鎖定中也跑一次假的 scrypt，錯誤一律「帳號或密碼錯誤」，只有密碼正確時才說明帳號已停用。改密碼與「登出其他裝置」都遞增 `session_version` 並重發這台的 cookie。依 IP 的登入失敗在記憶體（多實例下只是盡力而為），依帳號的在 `core_users`。
- 改密碼、登出其他裝置、刪除帳號要再輸入的密碼另外依帳號算次數，存在 `core_rate_limits`（`PASSWORD_ATTEMPTS`，三個共用，15 分鐘 5 次）：先 `recordAttempt()` 再驗，對了 `clearAttempts()`；不能先查後記，同時送出會多猜（`actions.test.ts` 同時送 20 次只驗 5 次）。
- CLI 的 `passwd` 跟網站的重設密碼一樣收回這個帳號所有手機的推播訂閱（站長的決定，同一個交易直接刪 `core_push_subscriptions`：CLI 用純 node 載入，不能 import `push/service.ts`）。
