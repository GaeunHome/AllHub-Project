// 內容與骨架共用 排得一樣串流進來時才不會跳
// 放在一般模組 伺服器元件才拿得到字串 從 use client 檔案匯入的只是參照

/** 橫幅裡的大數字與下面一排小格 fin-hero 標著有大數字 橫幅才拉高 標題縮成小字 */
export const BANNER_HERO = "fin-hero flex min-w-0 flex-col gap-4";

/** 橫幅大數字下面那一排 放不下時換行 */
export const BANNER_FACTS = "flex flex-wrap gap-2";

/** 橫幅右邊的常用動作 手機上排成一列 主要的記一筆比較寬 寬螢幕疊成一欄 */
export const BANNER_ACTIONS = "grid grid-cols-[2fr_1fr_1fr] gap-2.5 lg:grid-cols-1";

/** 一排四格的重點數字 手機上兩欄兩列 */
export const KEY_FIGURES = "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4";

/**
 * 站長同意的樣稿 寬螢幕左寬右窄大約 1.6 比 1 手機單欄
 * 每一欄各自是 page-stack 排欄寫在欄自己身上 不從外框挑第幾個子元素
 */
export const OVERVIEW_COLUMNS = "grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start";

/** 這個月要做的事與帳戶 文件裡排在圖表前面 手機上不用滑過三張圖 寬螢幕放回右欄 */
export const OVERVIEW_TODO = "page-stack min-w-0 lg:col-start-2 lg:row-start-1";

/** 資產走勢 本月分類支出 每月收支 寬螢幕在左欄 */
export const OVERVIEW_CHARTS = "page-stack min-w-0 lg:col-start-1 lg:row-start-1";

/** 總覽的帳戶小卡 兩欄 */
export const ACCOUNT_TILES = "grid grid-cols-2 gap-3";

/** 一個東西一張卡 同一列等寬等高 寬螢幕多排幾張 帳戶 持股 每月固定與分類共用 */
export const CARD_GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

/** 新增的按鈕排在最後一格 虛線框跟卡片一樣圓 */
export const ADD_TILE =
  "flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong p-5 text-sm font-semibold text-ink-soft transition-colors hover:border-[var(--muted)] hover:bg-surface-muted hover:text-ink";
