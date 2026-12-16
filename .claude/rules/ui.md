---
paths:
  - "src/**/web/**"
  - "src/core/ui/**"
  - "src/core/**/*.tsx"
  - "src/app/**"
  - "public/**"
  - "**/*.css"
---

# 畫面與樣式

各模組的配色與版面在模組的 `CLAUDE.md`，這裡只放全站的規則。

## 彈出視窗（`core/ui/dialog.tsx`）

- 原生 `<dialog>` 與 `showModal()` 只寫在這個檔（`architecture.test.ts` 檢查）。用 `DialogButton`，按鈕要自己排版時用 `useDialog()`＋`Dialog`。
- 用在：清單列裡的表單與詳情（不展開在列裡）、按鈕打開的表單、建立後要先收好的內容（邀請連結）。不在清單列裡又不常用的設定收在 `<details>` 或按了才展開的區塊；短的動作與狀態放 ⋮ 選單。
- 大小：`size` 的 sm／md／lg 給表單與短的詳情；內容多、要放大圖的詳情（星穹鐵道的角色詳情、Twitch 的主播詳情）用 `size="full"`，寬螢幕四周留 1rem、手機全螢幕、高度固定。
  - 角色詳情的立繪要完整、旁邊不能有白邊，也要大（站長的決定，以前反映過太小）：HoYoLAB 的立繪是 750×1624 的插畫、左右切齊畫布，舞台（`.sr-stage`）照畫布 5%–85% 那一段的比例，插畫的左右邊就是舞台的邊；寬螢幕跟面板一樣高、寬度照比例（右欄至少 28rem），手機滿寬。圖用 cover 只裁上下透明的地方（`.sr-stage-art`），不另外放大，也不做「看全圖」切換。整個面板同一個捲動區。手機上沒有標題列（站長選的）：名字、星級、屬性、命途、等級疊在立繪下方淡出的地方（`.sr-detail-head` 跟 `.sr-stage` 同一格，白字加深色漸層），關閉鈕是浮在右上角的圓形 `scene-button`（`.sr-detail-close-bar` 高度 0、黏在捲動區上方，捲到下面也按得到）；寬螢幕的標題列與關閉鈕照舊，標題的 id 只有一個。主播詳情的預覽限高，16:9 的螢幕不用捲動。
- 視窗的文字一律靠左（`.dialog` 的 `text-left`），從置中的空狀態打開也一樣；也不帶外面的文字陰影（`text-shadow: none`），從場景圖上加了陰影的白字裡打開（例如首頁天氣卡片的設定）字才不會糊。
- 表單一律用 `useDialogForm()`：onSubmit 送出（`<form action>` 送完一定清空欄位，失敗時打的字會不見），失敗留在視窗、焦點回到 `data-autofocus` 的欄位；有下一步的表單傳 `isDone`。
- 成功就關掉視窗，訊息用提示視窗（`done(message)` 先 `flushSync` 關掉再跳，報讀器才不會在關閉中的視窗裡念）。打開視窗的按鈕或整列會不見時，焦點移到最近還在的 `FOCUS_FRAME` 外框，不掉到 body、不移到提示視窗；會整塊換掉的區塊要標外框。
- 關閉不另外跳確認（Chrome 連按 Esc 擋不住），要保留的內容關掉後給「再看一次」。Esc、點背景、按 X 關閉；收起、卸載或被 Activity 藏起來時一定關掉（開著的 modal 會讓整份文件不能操作）；內容只在開著時算繪。
- 報讀器：打開時要讓人知道的說明用 `describedBy`，那段 `FormMessage` 加 `live={false}`。live region 不巢狀，也不放在按鈕裡（`CopyButton` 的結果念在旁邊一開始就在的 `status`）。
- 手機鍵盤：`data-autofocus` 的欄位一打開就叫出鍵盤，「儲存」不能被擋住。Android 靠 viewport 的 `interactiveWidget: "resizes-content"`；iOS 由 `showDialog()` 把看得到的範圍寫進 `--dialog-top`、`--dialog-keyboard`，`dialog.css` 照它排。按鈕列不改成固定在底部（會改到樣子，要先問）。一打開就聚焦搜尋框的視窗用 `AUTOFOCUS_UNLESS_TOUCH`。

## 回饋

- 只有一個按鈕的表單用 `ActionButton`，刪除類帶 `confirmMessage`。
- 成功一律用 `useToast()` 的提示視窗，不留在頁面上（站長的決定）。有欄位的表單錯誤放在欄位下面的 `FormFeedback`；視窗外的按鈕失敗也用提示視窗。
- 要一眼看到結果的（兌換碼、立即簽到、連結帳號）標題寫結果、內容寫原因：預期外的錯誤在 `runAction()` 的 scope 加 `titled`，內容只寫「原因不明（詳見伺服器 log）」；沒有標題的是「<動作>失敗（詳見伺服器 log）」。成功但要提醒的用 `warning`。
- 留在原地的例外：觀看頁翻譯面板的錯誤、`CopyButton` 的「已複製」、星穹鐵道各區塊讀不到的錯誤。
- 正式程式不能用原生 `alert()`（`architecture.test.ts` 檢查）。

## 外部圖片

- 頭像、縮圖、角色圖由瀏覽器直接向平台的 CDN 載入，網站與資料庫都不存：用 `ExternalImage`（載入失敗或沒有網址時顯示 `fallback`），圓形頭像用 `Avatar`。
- 網址一律先在伺服器經 `externalAssetUrl()`（開發時改寫到假伺服器，E2E 才不會連到真的 CDN）。
- 固定大小的圖給 `width`／`height`，填滿外框的用 `fill`（外框要是 relative）。畫面最上面一排的縮圖或預覽給 `loading="eager"`，`Scene` 的 `eager` 另外加 `fetchPriority="high"`（是 LCP）。
- 內建的靜態圖（遊戲的固定小圖示、天氣圖、國旗）用 `next/image` 直接畫，不經 `externalAssetUrl()` 與 `ExternalImage`。
- `next/image` 一律加 `unoptimized`（`architecture.test.ts` 檢查，原因見 security.md 的圖片最佳化）。

## 設計風格先問

- 改配色、字型、視覺語言、卡片與版面的排法、整頁改版或新頁面的樣子之前，先把方向與選項給站長看，確認後才動工；Impeccable、ui-ux-pro-max 這類工具的建議也一樣。跟著既有規則的小修正（對齊、間距、破版、對比、沿用現有元件）不用問。

## 畫面風格

- 全站簡潔中性（`globals.css` 的 token）。主色只有一個深藍，只用在主要按鈕、連結與焦點框；模組的品牌色（`data-accent`，`ModuleAccent`）只用在圖示與小標籤。
- 場景圖（站長要的，只有 icon 太陽春）：首頁、系統狀態、操作紀錄、帳號與交通頁用自己畫的向量圖（`public/images/scenes/`、`public/images/transit/`），不用外部素材、不放資料庫；管理頁不用橫幅。真實照片只有登入頁，作者與授權寫在同資料夾的 `LICENSE.md` 與 README 的〈第三方聲明〉。
- `public/images/` 要登入才讀得到，登入、註冊與重設密碼頁的照片放 `public/auth-photos/`。
- 字疊在圖上用 `Scene`：字色寫死白色（`text-white`），不換 `.scene` 的 CSS 變數（不然裡面打開的 `<dialog>` 也跟著變白），只有不含視窗的區塊才換（`.card-art`）。圖上的小按鈕用 `.scene-button`。
- 要一眼看到、不用打斷的事用 `NoticeStrip`＋`NoticeItem`（不一定用卡片，站長的決定），`action` 是接在說明後面的按鈕。不能復原的動作用 `.danger-zone`，平常收在 `<details>`。
- 圖示用 `core/ui/icon.tsx`（`UI_ICON_NAMES`，檔案在 `public/icons/ui/`）；卡片標題列 `CardHeader`、卡片外的區段標題 `SectionTitle`、空狀態 `EmptyState`。

## 主題頁

- Twitch、星穹鐵道、絕區零是固定深色，YouTube、理財、韓文學習跟著外觀切換（各自的配色見模組的 `CLAUDE.md`）。主題只換 CSS 變數，共用的 class 自動跟著換色，不另外複製一套元件。
- 整頁底色鋪滿（`:root:has(.theme-…:not([data-activity-hidden]))`），內容直接放在 AppShell 的外框裡，不再包大卡片。
- 只有 YouTube 連導覽列一起換；其他維持全站的導覽列（站長的決定）。固定深色的頁調色盤只放在 `PageTheme` 的外框上，`:root`／`html`／`body` 只換背景，導覽列改成不透明（半透明疊在深色底上會變灰，`page-theme.test.ts` 檢查）。
- 星穹鐵道的星空是 `body` 上的靜態 SVG，不加動畫（背景一動整頁都要重畫），彈出視窗用 `sr-dialog` 自己畫星空底。
- 外框一律用 `PageTheme`：Activity 藏起來時標上 `data-activity-hidden`，換頁時主題才不會漏過去。主題 class 只能放在 `PageTheme` 上（`architecture.test.ts` 檢查）。

## 樣式檔

- 跨元件的規則（token、base、主題頁的引入、觸控放大）在 `src/app/globals.css`，core 的元件樣式在 `src/core/ui/styles/*.css`，模組的在模組的 `web/*.css`（可以照區塊拆成 `<前綴>-*.css`）。都由 `globals.css` 用 `@import` 照原本的位置引入，順序不能換；這些檔不包 `@layer`、不寫 `@reference`、不從 TS import。主題的 `theme.css`、`page-background.css` 在 `@layer` 外面，元件的在 `@layer components` 裡、觸控放大的規則前面。
- 模組的檔只寫自己前綴的 class（`architecture.test.ts` 的 `MODULE_CSS_PREFIXES`）與自己的 `.theme-<id>`，core 的 class 只能接在它們的選擇器裡（例如 `.theme-youtube .switch`）。`@keyframes` 寫在 `globals.css`。`@theme` 的變數也帶自己的前綴，變數名稱不要寫進 md 或 TS（Tailwind 掃到會輸出到 `:root`）。`globals.css` 與 `core/ui/styles` 裡的模組 class 只能是 `SHARED_IN_GLOBALS` 列的（`:root` 另有理財的收入與支出兩個顏色）。
- 搬樣式時比對前後編譯出來的 CSS 要完全相同。
- 離線頁 `public/offline.html` 讀不到 Next 的 CSS，顏色照 token 抄過去，改 token 時一起改（見 `src/core/push/CLAUDE.md`）。

## 間距與對齊

主題頁也照這套，只換配色。

- 距離交給父層的 gap，子元素不加零散的 margin（例外：`details` 的展開內容、絕對定位、對齊用的負邊距）。頁面區塊之間 `page-stack`，卡片與表單裡 `stack`，欄位 `field`＋`field-label`，一排按鈕 `button-row`。
- 卡片內距一律 `card`；撐滿左右的清單 `card-list`＋`card-row`，只有清單的卡片是 `card p-0`＋`card-row`；卡片裡再小一級的區塊用 `panel`。頁首、區段標題、卡片對齊同一條左邊線。
- 主要頁面都在 AppShell 的外框裡（`SHELL_FRAME`＋`shell-frame`，導覽列與內容共用左右邊線，`app-shell.test.ts` 檢查）。
- 登入、註冊與重設密碼共用 `AuthCard`（站長選的照片分割版，`layout.css` 的 `.auth-*`）：寬螢幕左照片右表單（不包卡片），lg 以下照片變成上方的橫幅、表單是往上疊的 `card`；照片上的字用寫死的白色，攝影者署名寬螢幕在照片左下角、lg 以下在表單卡片下面。照片的檔案與載入見 `src/core/auth/CLAUDE.md`。
- 寬螢幕：清單與格線在 xl／2xl 加欄，表單類的頁面在 xl 改成兩三欄，輸入框限寬，不拉到整個畫面寬。
- 排欄（`col-span`、`row-span`）寫在元素自己身上，或把同一欄包成一個 `page-stack`；不從外框用 `[&>:first-child]`、`[&>:nth-child()]`、`*:first:` 挑第幾個（`PageHeader` 例外，`architecture.test.ts` 檢查）：Server Action 的表單開頭有隱藏 input，串流中的 Suspense 會多一個 `<template>`，第幾個會算錯。
- 同一個元件在不同地方寬度不同的用 `@container` 與容器查詢，不用螢幕寬度。

### 高度

- 按鈕、輸入框、下拉選單、分段選擇、`yt-pill` 與搜尋列是 44px；`btn-sm`、導覽膠囊、`yt-chip`、`yt-pill-sm`、⋮、`scene-button` 是 36px，觸控裝置一律放大到 44px（`globals.css` 最後的 `pointer: coarse`，模組的 class 寫在自己的檔）。太小的元素用透明的偽元素把點擊範圍撐到 44px。只有圖示的按鈕是正方形；chip 一律 22px（`src/__tests__/touch-targets.test.ts` 檢查）。
- 下拉選單（`select.input`）的箭頭是 CSS 畫的，離右邊框跟文字離左邊框一樣遠（使用者覺得原生的太貼右邊）。
- 輸入框 15px、觸控裝置 16px（iPhone 聚焦小於 16px 的欄位會放大整個畫面），`globals.css` 在 `@layer` 外面蓋回 16px；不用 `text-[13px]` 這類寫死的小字級（`touch-targets.test.ts` 檢查）。
- 同一列的卡片 grid 等寬等高、清單的列一樣高；頭像只用 `Avatar` 的五種大小；圖示與文字垂直置中；金額與數字靠右加 `tabular-nums`，同一欄用固定欄寬。

### 手機

- 單欄、左右內距 16px、不能橫向捲動；刻意橫捲的列（導覽列、頭像列、篩選膠囊列）在電腦上用滑鼠拖（`DRAG_SCROLL`）。
- 觸控裝置不用 `backdrop-filter` 的模糊（站長的決定：手機捲動時每一幀都要重算），在 `pointer: coarse` 時改成不透明；新的模糊效果也照這樣。
- 瀏海與 Home 指示條：viewport 有 `viewportFit: "cover"`，貼著畫面邊緣的東西都要讓開 safe area（`src/__tests__/mobile-viewport.test.ts` 檢查）。`appleWebApp` 的狀態列是 `default`；改成 `black-translucent` 時貼在導覽列下的元素也要加 `safe-area-inset-top`。

## 外觀（淺色／深色）

- 人像選單切換，存在瀏覽器（`allhub:theme`），寫在 `<html data-theme>`（跟隨系統時拿掉），`THEME_INIT_SCRIPT` 在第一次繪製前套用。`theme-color` 由 `applyThemeColor()` 在 `<head>` 最前面加自己的一個，不改 Next 輸出的那兩個（hydration 會對不上）。
- 深色的樣式一律用 `@variant dark`／`dark:`，不直接寫 `prefers-color-scheme`（`theme.test.ts` 檢查）。

## 文字

- 不用灰色的說明字（站長的決定）：狀態用標籤（`StatusChip`、`chip`）或圖示加正常大小的深色字；說明收進標題或欄位標籤旁的 `InfoTip`（一句、40 字以內、不用「。」「；」，`src/__tests__/info-tip-text.test.ts` 檢查）。跟著輸入變的試算與輸入時要看的規則寫在欄位下面，用 `text-ink`；空狀態、`notice`、`<details>`、視窗與選單裡的說明都是深色；時間、數量這類資料用 `text-ink-soft`，不用 `text-muted`（只給輸入框裡的圖示與裝飾的箭頭）；很長的內容才用 `<details>` 或移到 docs。
- 不用「·」串好幾件事（`src/__tests__/middle-dot.test.ts` 檢查）：用 `FactList`、上下兩行、左右兩欄，或各自一個 `span` 用 gap 隔開。
- 讀不到外部資料一律寫「暫時無法讀取」：可以加主詞（「時刻表暫時無法讀取」），後面不加「稍後再試」；按了按鈕才失敗的照舊接「請稍後再試」；使用者自己的 cookie 這類不會自己好的寫「無法讀取」。log、排程的摘要與系統狀態頁不在此限。

## 開關、停用與滑過

- 開關（`.switch-visual`）打開時圓鈕用 `--surface-solid`，不用 `@variant dark`（固定深色的頁在網站是淺色時也要換）。
- 停用的按鈕全站只有 `core/ui/styles/controls.css` 的一條規則（變淡、游標是不能按、滑過不換底色），模組不另外寫（`disabled-look.test.ts` 檢查）；送出中的 `ActionButton` 與通知開關游標換成等待（`BUSY_CLASS`）。
- 滑過與打開時的底色是字色混透明（`color-mix(in srgb, currentColor 7%, transparent)`），白字的地方才不會白底白字；不寫死 `--surface-muted` 這類淺色（`hover-look.test.ts` 檢查）。

## core/ui 的共用元件

都在 `src/core/ui/`，寫畫面前先看有沒有現成的，不在模組裡另做一份。

- `home-page.tsx`＋`home-card.tsx`：首頁的排版與卡片外框（`HomeSlot` 的 `shown` 給平常不出現的卡片；`HomeCard` 的 `variant` 是 `card`、`plain`、`bare`）。
- `card-error-boundary.tsx`：讀不到時只說讀不到、可以重試；`QuietErrorBoundary` 出錯時什麼都不畫。
- `scene.tsx`、`page-banner.tsx`：字疊在場景圖上的區塊與有場景圖的頁首。
- `notice-strip.tsx`：`NoticeStrip`＋`NoticeItem`。
- `user-avatar.tsx`：站內帳號的頭像；`avatar.tsx`：圓形頭像，只有 xs 到 xl 五種大小。
- `drag-scroll.ts`＋`drag-scroll-root.tsx`：橫向列加 `DRAG_SCROLL` 就能用滑鼠拖（旅遊看板有自己的拖曳，不加）。
- `skeleton.tsx`：`Skeleton` 與帶報讀文字的 `LoadingState`。
- `back-link.tsx`、`empty-state.tsx`、`external-image.tsx`、`status-chip.tsx`、`count-badge.tsx`、`password-input.tsx`、`copy-button.tsx`。
- `page-header.tsx`：`PageHeader`、`CardHeader`、`SectionTitle`。
- `form-message.tsx`：只放表單的錯誤；模組的 `actions.ts` 不轉出 `FormState`，一律從這裡 import。
- `toast.tsx`＋`toast-queue.ts`＋`toast-layer.ts`：提示視窗；Server Action 的結果跳提示一律包 `withToast(toast, action, { fallback, errors })`。
- `outside-press.ts`、`popup-position.ts`、`top-layer.ts`：彈出層共用的點外面收起、貼著按鈕定位與放進 top layer。外層有 `isolation`、`filter` 或 `container-type` 時 fixed 定位會被關在裡面，所以 ⋮ 選單、i 說明框與提示視窗一律放進 top layer（`more-menu.test.ts`、`info-tip.test.ts` 檢查）。
- `popup-layer.ts`：`popupLayerOpen()` 判斷有沒有彈出層開著，`listenPageKeys()` 給頁面的快捷鍵（有彈出層時不處理）；新的彈出層照這裡的方式宣告。
- `focus-frame.ts`：`FOCUS_FRAME` 與 `keepFocusInFrame()`。
- `action-button.tsx`：只有一個按鈕的表單，送出中再按不重送。
- `notify-toggle.tsx`＋`notify-toggle-form.ts`：通知開關。
- `media-grid.tsx`：首頁影音卡片的格線與骨架。
- `fact-list.tsx`：`FactList`＋`Fact`，標籤加值的列。
- `segmented-control.tsx`：`variant="field"` 給表單用。
- `local-pref.ts`：`createLocalPref()`，存在瀏覽器、跨分頁同步的偏好。
- `client-value.ts`：`useClientValue()`、`useHydrated()`，只有瀏覽器讀得到的值；不要再自己寫 `useSyncExternalStore` 配空的 subscribe。
- `html-flag.tsx`：存在瀏覽器的偏好標在 html 的屬性上，第一次繪製前就套用（YouTube 的劇院模式、交通的側邊欄）。
- `inline-script.ts`：同步腳本裡的值一律用 `scriptValue()`，不直接用 `JSON.stringify`（值裡有 `</script>` 會提早結束標籤）。
- `header-menus.tsx`：鈴鐺面板與人像選單。`useHeaderMenuRoot()` 只給包住按鈕與面板的外框，面板裡的項目用 `useHeaderMenu()`；用錯時按哪裡都算外面，項目全都點不到（`header-menus.test.ts` 檢查）。
- `delete-menu-item.tsx`：⋮ 選單裡先確認的刪除，新的一律用它，不自己用 `ActionButton` 組。
- `form-buttons.tsx`：視窗表單最下面的取消與送出。
- `more-menu.tsx`：⋮ 選單。打開視窗的項目帶 `aria-haspopup="dialog"`，按了就做完的帶 `data-closes-menu`；視窗要放在選單外面，才不會跟著卸載。
- `theme.ts`＋`theme-sync.tsx`：外觀。
- `info-tip.tsx`：`InfoTip`，滑過時反色；場景圖上反色會白底白字，所以 `.scene` 裡寫死白底深字。
- `dialog.tsx`：彈出視窗。
- `page-theme.tsx`：主題頁的外框。
- `live-clock.tsx`：`useClockStep()`、`useCurrentMinute()`、`LiveClock`，所有時鐘共用一個計時器，要現在時間時用它們。
