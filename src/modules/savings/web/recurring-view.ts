import type { UiIconName } from "@/core/ui/icon";
import type { DateKey, DueStatus } from "../lib/dates";
import { accountsWithHoldings, type HoldingLike } from "../lib/holdings";
import { DEFAULT_CATEGORY_ICON, categoryIconOf, type EntryKind, type RecurringMode } from "../lib/kinds";
import { accountIdsOf, bySortOrder, suggestAllocation, type AccountBalance, type AccountLike, type AllocationReason, type CategoryLike } from "../lib/ledger";
import type { MonthKey } from "../lib/month";
import { pendingItems, type PendingRecurring, type PendingRuleRow } from "../lib/pending";
import type { Quote } from "../lib/quotes";
import { monthlyAverage, nextRunDate, recurringNames, recurringTitle, scheduleDay } from "../lib/recurring";
import type { AccountChoice, CategoryOption, HoldingOption, RecurringDraft, SalaryAccountOption } from "./components/forms/options";
import { categoryOptions, formExtras, salaryAccountOptions } from "./form-options";
import type { RecurringPreset } from "./paths";
import { pendingEntries, type ConfirmDraft, type SalaryPrefill } from "./pending-view";
import { sortByNextDate } from "./settings-display";

// 每月固定頁與投資頁的定期定額 伺服器整理好畫面要的形狀

/** 這一期到了或 7 天內會到 跟總覽的這個月要做的事是同一期 */
type DueView = {
  period: MonthKey;
  date: DateKey;
  status: DueStatus;
  daysLeft: number;
  /** 之後還有幾期也到了 要照順序處理 */
  laterCount: number;
  confirm: ConfirmDraft | null;
  salary: SalaryPrefill | null;
};

export type RecurringRowView = {
  id: number;
  title: string;
  /** 例如 每月 10 日 遇假日寫在括號裡 */
  when: string;
  /** 從哪個帳戶 薪水寫入帳到哪裡 定期定額寫從哪裡扣 一般轉帳寫兩個帳戶 */
  accountText: string;
  kind: EntryKind;
  amount: number;
  mode: RecurringMode;
  icon: UiIconName;
  /** 停用的規則 或用到的帳戶停用了 都不會記帳 */
  paused: "rule" | "account" | null;
  /** 停用時是 null */
  nextDate: DateKey | null;
  due: DueView | null;
  /** 修改視窗帶入的原本內容 */
  draft: RecurringDraft;
};

/** 照每月規劃分 有目標的分到目標為止 */
export type AllocationLineView = { accountId: number; name: string; plan: number; target: number | null; suggested: number; reason: AllocationReason };

export type SalaryView = RecurringRowView & {
  receivingName: string;
  allocation: AllocationLineView[];
  /** 照預計金額分完後留在入帳帳戶的 */
  remainder: number;
};

export type RegularBuyView = RecurringRowView & { symbol: string | null; holdingName: string | null; fromName: string };

/** 修改分配視窗的一列 balance 是現在的餘額 */
export type AllocationAccount = { id: number; name: string; balance: number; monthlyPlan: number | null; targetAmount: number | null };

export type RecurringFormOptions = { accounts: AccountChoice[]; categories: CategoryOption[]; holdings: HoldingOption[]; today: DateKey };

/** 每月固定頁最上面一排 不是每月的照每月平均 停用的不算 */
export type RecurringFigures = { income: number; expense: number; subscription: number; regularBuy: number };

/** 總表的一種 跟新增時先選好的類型是同一組 */
export type RecurringGroup = RecurringPreset;

/** 總表上面的分頁 */
export type RecurringFilter = "all" | RecurringGroup;

/** 總表最下面的每月合計 跟最上面一排同一套算法 */
export type MonthlyTotals = { income: number; expense: number; regularBuy: number };

export type RecurringPageView = {
  figures: RecurringFigures;
  salaries: SalaryView[];
  regularBuys: RegularBuyView[];
  subscriptions: RecurringRowView[];
  others: RecurringRowView[];
  /** 每個分頁各自的每月合計 */
  totals: Record<RecurringFilter, MonthlyTotals>;
  form: RecurringFormOptions;
  /** 入帳並分配的入帳與轉入帳戶 */
  salaryAccounts: SalaryAccountOption[];
  /** 修改分配能改的帳戶 不含有持股的投資帳戶 */
  allocationAccounts: AllocationAccount[];
};

export type RecurringSources = {
  accounts: AccountLike[];
  rules: PendingRuleRow[];
  categories: (CategoryLike & { icon: string | null })[];
  holdings: HoldingLike[];
  /** 定期定額確認時估股數用 沒有持股或讀不到是 null */
  quotes: readonly Quote[] | null;
  balances: Map<number, AccountBalance>;
  today: DateKey;
};

/** 遇假日寫在括號裡 */
export function whenText(rule: Pick<PendingRuleRow, "dayOfMonth" | "intervalMonths" | "startMonth" | "holidayRule" | "createdAt">): string {
  const day = scheduleDay(rule);
  if (rule.holidayRule === "before") return `${day}（遇假日提前）`;
  if (rule.holidayRule === "after") return `${day}（遇假日延後）`;
  return day;
}

const toDraft = (rule: PendingRuleRow): RecurringDraft => ({
  id: rule.id,
  kind: rule.kind,
  accountId: rule.accountId,
  counterAccountId: rule.counterAccountId,
  categoryId: rule.categoryId,
  amount: rule.amount,
  note: rule.note,
  name: rule.name,
  dayOfMonth: rule.dayOfMonth,
  intervalMonths: rule.intervalMonths,
  startMonth: rule.startMonth,
  holidayRule: rule.holidayRule,
  holdingId: rule.holdingId,
  allocate: rule.allocate,
  subscription: rule.subscription,
  active: rule.active,
  lastPostedMonth: rule.lastPostedMonth,
  createdAt: rule.createdAt.toISOString(),
});

/** 跟總覽同一套 到了或 7 天內會到的最舊那一期 規則或帳戶停用的不列 */
function dueViews({ accounts, rules, categories, holdings, quotes, today }: RecurringSources): Map<number, DueView> {
  const items = pendingItems(rules, [], today, { accounts, categories, holdings }).filter((item): item is PendingRecurring => item.type === "recurring");
  const entries = pendingEntries(items, { accounts, rules, holdings, quotes, categories, fills: new Map(), today });
  return new Map(
    items.map((item): [number, DueView] => {
      const entry = entries.find((candidate) => candidate.rule?.ruleId === item.ruleId);
      const status = item.status === "needs-bill" ? "upcoming" : item.status;
      return [item.ruleId, { period: item.period, date: item.date, status, daysLeft: item.daysLeft, laterCount: item.laterCount, confirm: entry?.confirm ?? null, salary: entry?.salary ?? null }];
    }),
  );
}

/** 薪水 定期定額 訂閱與其他各一種 每一種照下一期排 */
export function recurringPageView(sources: RecurringSources): RecurringPageView {
  const { accounts, rules, categories, holdings, balances, today } = sources;
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const holdingById = new Map(holdings.map((holding) => [holding.id, holding]));
  const withHoldings = accountsWithHoldings(holdings);
  const names = recurringNames(sources);
  const due = dueViews(sources);

  const pausedOf = (rule: PendingRuleRow): RecurringRowView["paused"] => {
    if (!rule.active) return "rule";
    return accountIdsOf(rule).some((id) => accountById.get(id)?.active === false) ? "account" : null;
  };
  const accountName = (id: number | null) => (id === null ? undefined : names.accounts.get(id)) ?? "已刪除的帳戶";
  const accountTextOf = (rule: PendingRuleRow): string => {
    if (rule.holdingId !== null) return `從${accountName(rule.accountId)}扣`;
    if (rule.kind === "transfer") return `${accountName(rule.accountId)} → ${accountName(rule.counterAccountId)}`;
    if (rule.kind === "income") return `入帳到${accountName(rule.accountId)}`;
    return accountName(rule.accountId);
  };
  const iconOf = (rule: PendingRuleRow): UiIconName => {
    if (rule.holdingId !== null) return "chart-line";
    if (rule.kind === "transfer") return "arrow-left-right";
    const category = rule.categoryId === null ? undefined : categoryById.get(rule.categoryId);
    return category ? categoryIconOf(category.icon, rule.kind) : DEFAULT_CATEGORY_ICON[rule.kind];
  };
  const rowOf = (rule: PendingRuleRow): RecurringRowView => {
    const paused = pausedOf(rule);
    return {
      id: rule.id,
      title: recurringTitle(rule, names),
      when: whenText(rule),
      accountText: accountTextOf(rule),
      kind: rule.kind,
      amount: rule.amount,
      mode: rule.mode,
      icon: iconOf(rule),
      paused,
      nextDate: paused === null ? nextRunDate(rule, today) : null,
      due: due.get(rule.id) ?? null,
      draft: toDraft(rule),
    };
  };
  // 照下一期的日期排 停用的排在最後
  const ordered = (list: PendingRuleRow[]) =>
    sortByNextDate(
      list.map((rule) => {
        const row = rowOf(rule);
        return { id: rule.id, active: rule.active, accountPaused: row.paused === "account", nextDate: row.nextDate, rule, row };
      }),
    );

  const isSalary = (rule: PendingRuleRow) => rule.allocate && rule.kind === "income";
  const isRegular = (rule: PendingRuleRow) => rule.holdingId !== null;
  // 資料庫的 check 讓這幾種不會重疊 薪水是收入 定期定額是轉帳 訂閱是支出
  const groupOf = (rule: PendingRuleRow): RecurringGroup => (isSalary(rule) ? "salary" : isRegular(rule) ? "regular-buy" : rule.subscription ? "subscription" : "other");

  const salaries = ordered(rules.filter(isSalary)).map(({ rule, row }): SalaryView => {
    const plan = suggestAllocation(accounts, balances, rule.accountId, rule.amount, withHoldings);
    return {
      ...row,
      receivingName: names.accounts.get(rule.accountId) ?? "",
      allocation: plan.lines.map((line) => {
        const account = accountById.get(line.accountId);
        return { ...line, name: account?.name ?? "", plan: account?.monthlyPlan ?? 0, target: account?.targetAmount ?? null };
      }),
      remainder: plan.remainder,
    };
  });

  const regularBuys = ordered(rules.filter(isRegular)).map(({ rule, row }): RegularBuyView => {
    const holding = rule.holdingId === null ? undefined : holdingById.get(rule.holdingId);
    return { ...row, symbol: holding?.symbol ?? null, holdingName: holding?.name ?? null, fromName: names.accounts.get(rule.accountId) ?? "" };
  });

  // 停用的規則與用到停用帳戶的都不算 一般轉帳不是收入也不是支出
  const running = rules.filter((rule) => pausedOf(rule) === null);
  const totalsOf = (list: PendingRuleRow[]): MonthlyTotals => ({
    income: monthlyAverage(list.filter((rule) => rule.kind === "income")),
    expense: monthlyAverage(list.filter((rule) => rule.kind === "expense")),
    regularBuy: monthlyAverage(list.filter(isRegular)),
  });
  const totalsIn = (group: RecurringGroup) => totalsOf(running.filter((rule) => groupOf(rule) === group));
  const totals: Record<RecurringFilter, MonthlyTotals> = {
    all: totalsOf(running),
    salary: totalsIn("salary"),
    "regular-buy": totalsIn("regular-buy"),
    subscription: totalsIn("subscription"),
    other: totalsIn("other"),
  };

  const active = accounts.filter((account) => account.active).sort(bySortOrder);
  const receivers = active.filter((account) => !withHoldings.has(account.id));
  return {
    figures: { ...totals.all, subscription: totals.subscription.expense },
    salaries,
    regularBuys,
    subscriptions: ordered(rules.filter((rule) => groupOf(rule) === "subscription")).map(({ row }) => row),
    others: ordered(rules.filter((rule) => groupOf(rule) === "other")).map(({ row }) => row),
    totals,
    form: recurringFormOptions(accounts, categories, holdings, today),
    salaryAccounts: salaryAccountOptions(accounts, balances, withHoldings),
    allocationAccounts: receivers
      .filter((account) => account.kind !== "credit")
      .map((account) => ({ id: account.id, name: account.name, balance: balances.get(account.id)?.balance ?? 0, monthlyPlan: account.monthlyPlan, targetAmount: account.targetAmount })),
  };
}

/**
 * 固定收支表單的選項 含停用的帳戶 修改時才選得到原本的
 * 停用的投資帳戶裡的持股只在修改原本選它的定期定額時列出來
 */
function recurringFormOptions(accounts: AccountLike[], categories: RecurringSources["categories"], holdings: HoldingLike[], today: DateKey): RecurringFormOptions {
  const withHoldings = accountsWithHoldings(holdings);
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  return {
    accounts: [...accounts]
      .sort(bySortOrder)
      .map((account) => ({ id: account.id, name: account.name, kind: account.kind, active: account.active, ...formExtras(account), withHoldings: withHoldings.has(account.id) })),
    categories: categoryOptions(categories),
    holdings: [...holdings]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .flatMap((holding) => {
        const account = accountById.get(holding.accountId);
        return account?.kind === "investment" ? [{ id: holding.id, symbol: holding.symbol, name: holding.name, accountId: holding.accountId, accountName: account.name, active: account.active }] : [];
      }),
    today,
  };
}
