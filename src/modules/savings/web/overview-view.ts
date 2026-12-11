import { cardTotals } from "../lib/cards";
import type { ChecklistItem, ChecklistState } from "../lib/checklist";
import { daysBetween, dueText, formatSlashDate, latestOf, type DateKey } from "../lib/dates";
import { categoryIconOf, type AccountKind, type CardStyle, type CategoryIcon, type EntryKind } from "../lib/kinds";
import { UNCATEGORIZED_KEY, monthTotals, type CategoryLike, type CategoryMonthTotal, type MonthTotals } from "../lib/ledger";
import { formatTwd } from "../lib/money";
import type { MonthKey } from "../lib/month";
import { PENDING_LOOKAHEAD_DAYS } from "../lib/recurring";
import { setupStatus, type SetupStatus } from "../lib/setup";
import type { PendingSettlement } from "../service/flows";
import { accountDetails, settlementAccounts, type BillDraft, type CreditDetail, type HoldingView, type PayCardDraft } from "./account-details";
import type { AccountsInput, AccountsState } from "./accounts-state";
import { cardStatusView, cardStyles } from "./accounts-view";
import type { AccountOption, CategoryOption, EntryFormOptions } from "./components/forms/options";
import type { BalanceAccount } from "./components/forms/update-balance";
import { expenseRows, type ExpenseRow } from "./expense-rows";
import { balanceAccounts, categoryOptions, depositOptions, entryFormOptions } from "./form-options";
import { overdueBadge, plannedAmount } from "./format";
import type { ChecklistView } from "./overview-data";
import type { PendingEntry } from "./pending-view";

// 總覽的資料 伺服器元件整理好再交給畫面

/** required 是還沒有任何帳戶 開始設定就是整個總覽 */
export type SetupView = { status: SetupStatus[]; needsCategories: boolean; required: boolean };

export function setupView(accounts: readonly { kind: AccountKind }[], rules: readonly { allocate: boolean; holdingId: number | null }[], categories: readonly unknown[]): SetupView {
  return { status: setupStatus({ accounts, rules }), needsCategories: categories.length === 0, required: accounts.length === 0 };
}

/** 沒有那種帳戶的是 null 那一段就不寫 */
export type HeroView = {
  total: number;
  /** 比昨天 昨天的投資照成本算時是 null */
  change: { total: number; investment: number } | null;
  deposit: number | null;
  /** 存款最早的一天還沒交割的合計 扣款是負的 later 是之後還有幾天 */
  settling: { date: DateKey; amount: number; later: number } | null;
  investment: { value: number; cost: number; profit: number; priced: boolean; quoteDate: DateKey | null } | null;
  cardOwed: number | null;
};

type HeroExtras = { change?: HeroView["change"]; pending?: readonly PendingSettlement[] };

/**
 * 只算啟用中的帳戶 合計是 accountsState 算好的 有持股的證券帳戶寫有沒有讀到股價與收盤日
 * 比昨天由走勢算好帶進來 還沒交割的只看啟用中的存款
 */
export function heroView({ accounts }: Pick<AccountsInput, "accounts">, { summary, investments, cards }: Pick<AccountsState, "summary" | "investments" | "cards">, { change = null, pending = [] }: HeroExtras = {}): HeroView {
  const has = (kind: AccountKind) => accounts.some((account) => account.active && account.kind === kind);
  const held = accounts.flatMap((account) => {
    const value = account.active && account.kind === "investment" ? investments.get(account.id) : undefined;
    return value ? [value] : [];
  });

  return {
    total: summary.assets,
    change,
    deposit: has("deposit") ? summary.deposit : null,
    settling: earliestSettling(accounts, pending),
    investment: has("investment")
      ? { value: summary.investment.value, cost: summary.investment.cost, profit: summary.investment.profit, priced: held.every((value) => value.priced), quoteDate: latestOf(held.map((value) => value.date)) }
      : null,
    cardOwed: has("credit") ? cards.due : null,
  };
}

function earliestSettling(accounts: Pick<AccountsInput, "accounts">["accounts"], pending: readonly PendingSettlement[]): HeroView["settling"] {
  const deposits = new Set(accounts.filter((account) => account.active && account.kind === "deposit").map((account) => account.id));
  const counted = pending.filter((item) => deposits.has(item.accountId));
  const dates = [...new Set(counted.map((item) => item.date))].sort();
  if (dates.length === 0) return null;
  const amount = counted.filter((item) => item.date === dates[0]).reduce((sum, item) => sum + item.amount, 0);
  return { date: dates[0], amount, later: dates.length - 1 };
}

/** 總覽的持股表 啟用中的證券帳戶照順序 0 股的不列 買賣在投資頁 */
export function holdingRows(input: AccountsInput, state: AccountsState): HoldingView[] {
  const active = new Set(input.accounts.filter((account) => account.active && account.kind === "investment").map((account) => account.id));
  return accountDetails(input, state).flatMap((detail) => (detail.kind === "investment" && active.has(detail.id) ? detail.holdings.filter((holding) => holding.shares > 0) : []));
}

/** 總覽右欄的帳戶小卡 信用卡寫未繳 cardStyle 只有信用卡有 */
export type AccountTile = { id: number; name: string; kind: AccountKind; amount: number; cardStyle: CardStyle | null };

const TILE_ORDER: readonly AccountKind[] = ["deposit", "investment", "credit"];

/**
 * 跟總資產同一套算法 證券帳戶有持股的用市值 信用卡未繳只算帳單
 * 卡面顏色跟帳戶頁那張卡一樣
 */
export function accountTiles({ accounts }: Pick<AccountsInput, "accounts">, { balances, investments, bills }: Pick<AccountsState, "balances" | "investments" | "bills">): AccountTile[] {
  const styles = cardStyles(accounts);
  const amountOf = (account: AccountsInput["accounts"][number]): number => {
    const balance = balances.get(account.id)?.balance ?? 0;
    if (account.kind === "investment") return investments.get(account.id)?.value ?? balance;
    if (account.kind === "credit") {
      const bill = bills.get(account.id);
      return bill ? cardTotals([bill]).due : 0;
    }
    return balance;
  };
  return TILE_ORDER.flatMap((kind) =>
    accounts
      .filter((account) => account.active && account.kind === kind)
      .map((account) => ({ id: account.id, name: account.name, kind, amount: amountOf(account), cardStyle: kind === "credit" ? (styles.get(account.id) ?? null) : null })),
  );
}

/** status 是帳戶頁那張卡的狀態 一項一行 */
export type CardTarget = { id: number; name: string; status: string[]; bill: BillDraft; pay: PayCardDraft };

export type HoldingTarget = { holding: HoldingView; accountName: string };

/** 信用卡照帳單繳 有持股的證券帳戶照股價算 都不能更新餘額 */
export type BalanceTarget = BalanceAccount;

/** 常用動作的按鈕打開的視窗要的東西 */
export type QuickActionsView = {
  entry: EntryFormOptions;
  cards: CardTarget[];
  holdings: HoldingTarget[];
  balances: BalanceTarget[];
  /** 繳卡費與買賣股票的扣款帳戶 */
  depositAccounts: AccountOption[];
  /** 帳單差額的分類 */
  categories: CategoryOption[];
  hasInvestmentAccount: boolean;
  today: DateKey;
};

type RuleLike = Parameters<typeof settlementAccounts>[0][number];

/** 帳戶的詳情跟帳戶頁同一套算法 帳單與繳款的預設才會一致 */
export function quickActionsView(input: AccountsInput, state: AccountsState, categories: Pick<CategoryLike, "id" | "name" | "kind">[], rules: RuleLike[]): QuickActionsView {
  const details = accountDetails(input, state, settlementAccounts(rules));
  const entry = entryFormOptions(input.accounts, categories, input.today, state.withHoldings);
  const cardTarget = (detail: CreditDetail): CardTarget => {
    const status = cardStatusView(detail);
    const lines = [...status.facts.map(({ label, value }) => `${label} ${value}`), ...(status.badge ? [status.badge.label] : [])];
    return { id: detail.id, name: detail.name, status: lines, bill: detail.bill, pay: detail.pay };
  };

  return {
    entry,
    cards: details.flatMap((detail) => (detail.kind === "credit" ? [cardTarget(detail)] : [])),
    holdings: details.flatMap((detail) =>
      detail.kind === "investment" ? detail.holdings.map((holding) => ({ holding, accountName: detail.name })) : [],
    ),
    balances: balanceAccounts(input.accounts, state),
    depositAccounts: depositOptions(input.accounts),
    categories: categoryOptions(categories),
    hasInvestmentAccount: details.some((detail) => detail.kind === "investment"),
    today: input.today,
  };
}

/** 這個月要做的事的一列 entry 是要處理的那一列打開的視窗內容 */
export type ChecklistRow = {
  key: string;
  title: string;
  state: ChecklistState;
  /** 日期 上個月沒做完的標出來 */
  date: string;
  /** 狀態 例如待填帳單 逾期的改用標籤所以常常是 null */
  note: string | null;
  amountText: string;
  /** 只有逾期的有標籤 */
  badge: ReturnType<typeof overdueBadge> | null;
  entry: PendingEntry | null;
};

const TO_DO: readonly ChecklistState[] = ["todo", "overdue"];

/** 還要做的 包括逾期的 */
const isToDo = (item: Pick<ChecklistItem, "state">) => TO_DO.includes(item.state);

/** 信用卡的日期 待填帳單是結帳日 填了之後是截止日 */
function dateLabel(item: ChecklistItem): string {
  const date = formatSlashDate(item.date);
  switch (item.cardStage) {
    case "unbilled":
      return `${date} 結帳`;
    case "needs-bill":
      return `${date} 已結帳`;
    case "unpaid":
    case "paid":
      return `${date} 截止`;
    default:
      return date;
  }
}

function stateNote(item: ChecklistItem, today: DateKey): string | null {
  const finishedOn = (verb: string, fallback: string) => (item.doneOn && item.doneOn !== item.date ? `${formatSlashDate(item.doneOn)} ${verb}` : fallback);
  switch (item.state) {
    case "done":
      return item.kind === "card" ? finishedOn("繳清", "已繳清") : finishedOn("完成", "完成");
    case "auto-done":
      return "已自動記帳";
    case "skipped":
      return "已略過";
    case "auto":
      return "自動記帳";
    case "todo":
    case "overdue": {
      if (item.cardStage === "unbilled") return "結帳後填帳單";
      if (item.cardStage === "needs-bill") return "待填帳單";
      const days = daysBetween(today, item.date);
      // 7 天內就能處理 按不了是因為更早的那一期還沒處理
      if (!item.actionable && days <= PENDING_LOOKAHEAD_DAYS) return "先處理前一期";
      return item.state === "todo" && days >= 0 ? dueText(days) : null;
    }
  }
}

function amountText(item: ChecklistItem, kind: EntryKind): string {
  if (item.amount === null) return "";
  if (item.estimated) return `約 ${formatTwd(item.amount)}`;
  return plannedAmount(kind, item.amount);
}

/** 照 monthChecklist 排好的順序 收入的固定收支金額前面加加號 */
export function checklistRows(view: Pick<ChecklistView, "items" | "entries" | "today" | "incomeRules">): ChecklistRow[] {
  const entries = new Map(view.entries.map((entry) => [entry.row.key, entry]));
  return view.items.map((item) => {
    const entry = isToDo(item) && item.actionable ? (entries.get(item.key) ?? null) : null;
    const income = item.kind === "salary" || (item.ruleId !== null && view.incomeRules.has(item.ruleId));
    return {
      key: item.key,
      title: item.title,
      state: item.state,
      date: item.carriedOver ? `上個月 ${dateLabel(item)}` : dateLabel(item),
      note: stateNote(item, view.today),
      amountText: amountText(item, income ? "income" : "expense"),
      badge: item.state === "overdue" ? overdueBadge(daysBetween(view.today, item.date)) : null,
      entry,
    };
  });
}

type UrgentRow = { key: string; tone: "danger" | "warning"; title: string; detail: string };

/** 不能再放著的事 逾期的與等著填的帳單 首頁與總覽的提示列共用 */
export function urgentRows(rows: readonly ChecklistRow[]): UrgentRow[] {
  return rows.flatMap((row): UrgentRow[] => {
    if (row.badge) return [{ key: row.key, tone: "danger", title: row.title, detail: `${row.badge.label} ${row.amountText}`.trim() }];
    if (row.entry?.row.action === "bill") return [{ key: row.key, tone: "warning", title: row.title, detail: `待填帳單 ${row.amountText}`.trim() }];
    return [];
  });
}

/** 首頁卡片與總覽的標題列 還有幾件與最近要做的那一件 */
export function checklistSummary(items: readonly ChecklistItem[]): { remaining: number; next: ChecklistItem | null } {
  const toDo = items.filter(isToDo);
  return { remaining: toDo.length, next: toDo[0] ?? null };
}

/** 本月支出的一列多了分類圖示 未分類用其他的圖示 */
type MonthExpenseRow = ExpenseRow & { icon: CategoryIcon };

type MonthView = MonthTotals & { rows: MonthExpenseRow[] };

export function monthView(categories: (CategoryLike & { icon: string | null })[], totals: CategoryMonthTotal[], month: MonthKey): MonthView {
  const byId = new Map(categories.map((category) => [String(category.id), category]));
  const rows = expenseRows(categories, totals, month).map((row) => {
    const category = row.category === UNCATEGORIZED_KEY ? undefined : byId.get(row.category);
    return { ...row, icon: category ? categoryIconOf(category.icon, "expense") : ("circle-dot" as const) };
  });
  return { ...monthTotals(totals, month), rows };
}

/** percent 是橫條畫多長 overBudget 是超過預算 畫成紅色 */
export type CategoryBar = ExpenseRow & { percent: number; overBudget: boolean };

/** 有預算的畫已用多少 沒有預算的畫佔本月支出的比例 */
export function categoryBars(rows: readonly ExpenseRow[]): CategoryBar[] {
  const total = rows.reduce((sum, row) => sum + row.spent, 0);
  return rows.map((row) => ({
    ...row,
    percent: row.budget !== null ? (row.barPercent ?? 0) : total > 0 ? Math.round((row.spent / total) * 1000) / 10 : 0,
    overBudget: row.over > 0,
  }));
}
