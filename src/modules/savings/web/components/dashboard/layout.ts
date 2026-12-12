// 內容與骨架共用 排得一樣串流進來時才不會跳
// 放在一般模組 伺服器元件才拿得到字串 從 use client 檔案匯入的只是參照

/** 標題列右邊的常用動作 記一筆比較寬 */
export const HEAD_ACTIONS = "grid grid-cols-[2fr_1fr_1fr] gap-2 sm:flex";

/**
 * 站長通過的樣稿 xl 三欄 左走勢與收支 中持股 右要做的事與帳戶 lg 兩欄 手機單欄
 * 排欄寫在欄自己身上 不從外框挑第幾個子元素 文件順序是手機與報讀器的順序
 */
export const OVERVIEW_COLUMNS =
  "grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start xl:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)]";

/** 這個月要做的事與帳戶 文件裡排第一個 手機上不用滑過圖表 寬螢幕在最右欄 */
export const OVERVIEW_TODO = "flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3 xl:row-span-1";

/** 持股表與每月收支 lg 在左欄上面 xl 在中間 */
export const OVERVIEW_HOLDINGS = "flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-1 xl:col-start-2";

/** 資產走勢與本月收支 lg 在左欄下面 xl 在最左欄 */
export const OVERVIEW_CHARTS = "flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-2 xl:col-start-1 xl:row-start-1";

/**
 * 站長通過的投資頁樣稿 2xl 右邊多一欄放持股配置與每月回顧 第二列撐滿 定期定額才緊接在持股下面
 * 文件順序是持股 配置與回顧 定期定額 也是手機的順序 寬螢幕由各欄自己的 col-start 放回原位
 */
export const INVESTMENTS_COLUMNS = "grid gap-8 2xl:grid-cols-[minmax(0,1fr)_25rem] 2xl:grid-rows-[auto_1fr] 2xl:items-start";

export const INVESTMENTS_HOLDINGS = "min-w-0 2xl:col-start-1 2xl:row-start-1";

/** 1280 到 1535 放右欄時持股與定期定額的名稱被擠成好幾行 所以 2xl 才疊在右欄 之前兩張並排在持股下面 */
export const INVESTMENTS_SIDE = "grid min-w-0 gap-8 md:grid-cols-2 md:items-start 2xl:col-start-2 2xl:row-span-2 2xl:row-start-1 2xl:grid-cols-1";

export const INVESTMENTS_REGULAR = "min-w-0 2xl:col-start-1 2xl:row-start-2";

/** 一個東西一張卡 同一列等寬等高 寬螢幕多排幾張 帳戶 持股 每月固定與分類共用 */
export const CARD_GRID = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";

/** 新增的按鈕排在最後一格 虛線框跟面板一樣圓 */
export const ADD_TILE =
  "flex min-h-20 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line-strong p-4 text-sm font-semibold text-ink-soft transition-colors hover:border-[var(--muted)] hover:bg-surface-muted hover:text-ink";
