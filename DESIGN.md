---
name: AllHub 理財
description: 理財模組（.theme-savings）的盤後看盤帳本：報價列、細框面板、等寬數字、紅漲綠跌
colors:
  page-bg-light: "#eef2f7"
  page-bg-dark: "#070d18"
  panel-light: "#ffffff"
  panel-dark: "#0c1524"
  panel-muted-light: "#f1f4f8"
  panel-muted-dark: "#111d31"
  sunken-light: "#e3e9f1"
  sunken-dark: "#18263d"
  hairline-light: "#d5dde8"
  hairline-dark: "#1f2f48"
  hairline-strong-light: "#b8c4d4"
  hairline-strong-dark: "#2c4060"
  ink-light: "#0f172a"
  ink-dark: "#e6edf7"
  ink-soft-light: "#3b4a5e"
  ink-soft-dark: "#a9b8cd"
  tape-teal-light: "#0e7490"
  tape-teal-dark: "#22d3ee"
  tape-teal-soft-light: "#e0f1f5"
  tape-teal-line-light: "#a5d8e2"
  on-teal-dark: "#04222b"
  quote-up-light: "#d92d20"
  quote-up-dark: "#ff5a5f"
  quote-down-light: "#0f8a5f"
  quote-down-dark: "#2fd17c"
  warn-amber-light: "#b45309"
  warn-amber-dark: "#f5a524"
  deposit-blue-light: "#2563eb"
  deposit-blue-dark: "#3b82f6"
typography:
  quote-lead:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.11
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  quote:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  page-title:
    fontFamily: "Geist, PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  panel-title:
    fontFamily: "Geist, PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: "Geist, PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  ledger-num:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  label:
    fontFamily: "Geist, PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
rounded:
  tick: "1px"
  tag: "4px"
  panel: "6px"
  meter: "9999px"
spacing:
  hairline: "1px"
  cell-y: "10px"
  column-gap: "12px"
  cell-x: "16px"
  page-gap: "16px"
components:
  panel:
    backgroundColor: "{colors.panel-light}"
    rounded: "{rounded.panel}"
    padding: "16px"
  quote-cell:
    backgroundColor: "{colors.panel-light}"
    textColor: "{colors.ink-light}"
    typography: "{typography.quote}"
    padding: "10px 16px"
  quote-tag:
    textColor: "{colors.ink-soft-light}"
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
    padding: "0 6px"
  tab:
    textColor: "{colors.ink-soft-light}"
    typography: "{typography.body}"
    rounded: "{rounded.tag}"
    height: "36px"
    padding: "0 14px"
  tab-current:
    backgroundColor: "{colors.tape-teal-light}"
    textColor: "{colors.panel-light}"
  tab-current-dark:
    backgroundColor: "{colors.tape-teal-dark}"
    textColor: "{colors.on-teal-dark}"
  ticker:
    backgroundColor: "{colors.tape-teal-soft-light}"
    textColor: "{colors.tape-teal-light}"
    typography: "{typography.ledger-num}"
    rounded: "{rounded.tag}"
  button-primary:
    backgroundColor: "{colors.tape-teal-light}"
    textColor: "{colors.panel-light}"
    rounded: "{rounded.panel}"
  meter:
    backgroundColor: "{colors.sunken-light}"
    rounded: "{rounded.meter}"
    height: "6px"
---

> 這份只記錄理財模組（`.theme-savings`）的設計，不是 AllHub 全站的設計系統；其他頁照 `.claude/rules/ui.md`。

# Design System: AllHub 理財

## Overview

**Creative North Star: "盤後看盤的帳本"**

理財是一張收盤後攤開的帳本，用券商盤後畫面的語言寫自己的錢：最上面一排報價列，下面是 1px 細框的面板，數字全用等寬字對齊，漲紅跌綠，該處理的事用橙色。畫面是平的，深淺靠底色與面板的明度差，不靠陰影。

它取代了先前的理財外觀（照片橫幅、藍綠配色、大圓角白卡），那一套已經移除，不要拿回來。導覽列維持全站的樣子，調色盤只放在 `PageTheme` 外框（`.theme-savings`）上，整頁只換一片平的底色。

模組的行為、版面與文字規則在 `src/modules/savings/CLAUDE.md`；全站的畫面規則（灰字、中間點、暫時無法讀取、數字不做動畫）在 `.claude/rules/ui.md`，這裡不重複。

**Key Characteristics:**
- 報價列當首屏主角，第一格最大、左邊淡淡的青色漸層。
- 面板 4 到 6px 小圓角、1px 細框、沒有陰影。
- 金額、日期、股數一律 Geist Mono 加 tabular-nums。
- 紅漲綠跌（台股習慣），錯誤與逾期改用橙色。
- 深淺色兩套都完整，跟著網站的外觀切換。

## Colors

冷色的深藍黑或灰白底上，只有一個青色強調，其餘的顏色都在講數字的方向。

### Primary
- **盤帶青 Tape Teal**（淺 #0e7490／深 #22d3ee）：目前分頁的底、主要按鈕、面板標題前的短線、下一件事的日期、預算細長條、投資的圖表色。淺色時在白底上有 4.5:1。
- **淡青 Teal Soft**（淺 #e0f1f5／深 青色 12% 透明）：股票代號框與圖示圓底、報價列主角格的漸層。

### Secondary
- **漲紅 Quote Up**（淺 #d92d20／深 #ff5a5f）：正的損益、漲、收入、買進記號。
- **跌綠 Quote Down**（淺 #0f8a5f／深 #2fd17c）：負的損益、跌、支出、賣出記號。
- **警示橙 Warn Amber**（淺 #b45309／深 #f5a524）：逾期、超過預算、信用卡未繳、要先處理的件數。理財頁的 `--danger` 整組也換成這個橙色。
- **存款藍 Deposit Blue**（淺 #2563eb／深 #3b82f6）：資產走勢裡存款那一段。

### Neutral
- **頁底**（淺 #eef2f7／深 #070d18）：一片平的顏色，不放背景圖。
- **面板**（淺 #ffffff／深 #0c1524），**次一層**（淺 #f1f4f8／深 #111d31），**凹槽**（淺 #e3e9f1／深 #18263d）。
- **細框**（淺 #d5dde8／深 #1f2f48），**強細框**（淺 #b8c4d4／深 #2c4060，用在標籤框與零軸）。
- **墨色**（淺 #0f172a／深 #e6edf7），**次墨色**（淺 #3b4a5e／深 #a9b8cd，標籤與表頭，不是灰色說明字）。

### Named Rules
**The 紅是漲 Rule.** 紅色只表示漲與收入；任何錯誤、逾期、超支都用橙色，不能用紅色，免得跟漲混在一起。
**The 一個強調色 Rule.** 青色是唯一的強調色；藍色只出現在存款的圖表段。

## Typography

**Display / Body:** Geist，中文落到 PingFang TC、Noto Sans TC、Microsoft JhengHei。
**Label-Mono:** Geist Mono（`--font-mono`），所有數字的字面，帶 `-0.01em` 字距與 tabular-nums，像券商報價。

### Hierarchy
- **報價主角**（700，30px，sm 以上 36px，字距 -0.025em）：報價列第一格的總資產或總市值，一頁只有一個。
- **報價**（600，20px，等寬）：報價列其他格的數字。
- **頁標題**（700，20px）：標題列的「理財」。
- **面板標題**（700，16px）：前面一條 3px 寬、0.875em 高的青色短線。
- **本月收支格**（600，18px，等寬）。
- **內文與表格**（400 到 600，14px）：表格與清單的數字套 `.fin-num` 或在 `.fin-ledger` 裡自動變等寬。
- **標籤**（500 到 600，12px）：報價格的標題、表頭、資料日期標籤。

### Named Rules
**The 數字一律等寬 Rule.** 畫面上的金額、股價、股數、日期都是等寬字加 tabular-nums；新的數字位置用 `.fin-num`，不要只加 tabular-nums。

## Layout

- 整頁：標題列（理財、年月、分頁、記一筆 轉帳 更多）→ 報價列 → 面板；區塊之間 16px，欄與面板之間 12px。
- 報價列 `.fin-quotes`：手機兩欄、第一格整列；64rem 以上排成一列，第一格 1.6 倍寬。格子之間的分隔是外框底色從 1px 間隔透出來，不畫邊線。`.fin-quotes-even` 每格等寬（每月固定）。
- 總覽三欄（`components/dashboard/layout.ts` 的 `OVERVIEW_*`）：xl 為 1 : 1.45 : 1（左走勢與收支、中持股、右要做的事與帳戶），lg 兩欄，手機單欄且文件順序把要做的事排在前面。帳戶、投資與設定的卡片用 `CARD_GRID`（sm 2、xl 3、2xl 4 欄）。
- 格子內距 16px × 10px；面板內距 16px，貼邊的清單與表格用 `card p-0` 再自己給 16px。
- 斷點照 Tailwind：sm 40rem、lg 64rem、xl 80rem、2xl 96rem。手機不能左右捲動。

## Elevation & Depth

平面。`.theme-savings` 把 `--elevation-card` 設成 `none`，面板靠比底亮一階的底色與 1px 細框分層；主角報價格用淡青漸層而不是陰影。

**Shadow Vocabulary**
- `--elevation-lift`（淺 `0 12px 28px -18px rgb(15 23 42 / 0.35)`；深 `0 16px 40px -16px rgb(0 0 0 / 0.8)`）：只給浮在上面的選單與視窗。
- 信用卡卡面 `.fin-face` 自帶金屬切面的內陰影與落影，是實物的模擬，只用在卡面。

**The 細框不浮 Rule.** 面板、報價列、表格都不加陰影。

## Shapes

小圓角加細框：面板與按鈕、輸入框 6px（`rounded-md`），分頁、日期標籤、股票代號 4px，標題短線 1px，細長條全圓。圖表的長條上緣 4px，資產走勢的買賣記號是轉 45 度的 6px 小方塊。新增的格子用虛線框，跟面板一樣 6px。

## Components

- **標題列與分頁**（`.fin-head`、`.fin-tabs`）：分頁是一條細框裡的一排小按鈕，目前這一頁是青色底，滑過換成次一層的底。
- **報價列**（`QuoteStrip`、`Quote`，`dashboard/quote-strip.tsx`）：每格是標籤、數字、下面一行小字；漲跌用 `Change`，前面的 ▲▼ 只給眼睛看（`aria-hidden`），報讀器念正負號，基數不大於 0 時不寫百分比。
- **資料日期標籤**（`QuoteTag`、`.fin-tag`）：12px 等寬的小框，只寫資料的日期或比較基準（「12/10 收盤」「比昨天」），不當分類標籤。
- **面板**（共用的 `.card`，理財頁覆寫成 6px、16px 內距）：標題列左邊短線加標題，右邊是件數或「全部」之類的連結。
- **帳本表**（`.fin-ledger`）：數字靠右、表頭 12px 次墨色、列之間一條細線，最後一列沒有線。
- **本月收支**（`.fin-flow`）：收入、支出、結餘三格，分隔線同報價列的做法。
- **要做的事**（`.fin-check`）：一件一列，日期、名稱、金額一行，狀態與按鈕一行；下一件的日期是青色，逾期整列淡橙底、日期橙色。
- **帳戶列**（`.fin-rows`、`.fin-row`）與**持股列**（`.fin-holding`）：手機上名稱與金額一行、細節往下排，寬螢幕照欄對齊。
- **股票代號**（`.fin-ticker`）：淡青底、青色字、4px。
- **細長條**（`.fin-meter`）：凹槽色底、青色填色，超過預算換橙色，旁邊另外寫超過多少。
- **圖表**（`.fin-chart`、`.fin-bar*`）：零軸用強細框色，其他格線用細框色；圖例是 12px 的小方塊。

## Do's and Don'ts

### Do:
- **Do** 數字一律等寬字（`.fin-num` 或放在 `.fin-ledger`、`.fin-quote-value` 裡）。
- **Do** 漲與收入用 `--fin-up`，跌與支出用 `--fin-down`，逾期與超支用 `--fin-warn`。
- **Do** 面板用 1px 的 `--line` 細框、6px 圓角、不加陰影。
- **Do** 資料的日期或比較基準用 `.fin-tag` 寫在數字旁邊。
- **Do** 新頁面沿用 `SavingsPageFrame`、報價列與 `CARD_GRID`，不另做一套外框。

### Don't:
- **Don't** 用紅色表示錯誤、逾期或超過預算。
- **Don't** 把照片橫幅、大圓角白卡、玻璃效果的小格拿回理財頁。
- **Don't** 在面板與報價列加陰影或背景圖。
- **Don't** 用青色以外的強調色；藍色只給存款的圖表段。
- **Don't** 把 `.fin-tag` 當成標題上方的小字標籤或分類標記用。
