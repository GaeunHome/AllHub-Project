import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, lte, min, sql, type SQL } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { savingsAccounts, savingsHoldings, savingsTransactions } from "../data/schema";
import type { DateKey } from "../lib/dates";
import type { CategoryKind, TransactionKind } from "../lib/kinds";
import type { AccountDayFlow, AccountMonthFlow, CategoryMonthTotal } from "../lib/ledger";
import { dateToMonth, type MonthKey } from "../lib/month";
import type { TradeRecord } from "../lib/review";

// 紀錄的彙總 餘額 資產走勢 信用卡帳單與統計都從這裡讀 算不算進餘額只定義在 countsInBalance

const t = savingsTransactions;
// 買賣到交割日才動到帳戶 其他紀錄沒有交割日 照紀錄的日期
const SETTLED_ON = sql<string>`coalesce(${t.settleDate}, ${t.date})`;
// sum 的結果是 bigint 驅動程式回字串 累計可能超過 int 所以不在 SQL 轉型
const sumOf = (kind: TransactionKind) => sql<number>`coalesce(sum(${t.amount}) filter (where ${t.kind} = ${kind}), 0)`.mapWith(Number);

type FlowSide = typeof t.accountId | typeof t.counterAccountId;

/**
 * 算進餘額的紀錄 只有那一邊帳戶開始記帳那天與之後的 更早的已經包含在起始餘額裡
 * 開始記帳日跟 lib/ledger 的 accountStartDate 同一個規則 沒選過的舊帳戶照建立的台北日期
 */
export function countsInBalance(side: FlowSide): SQL {
  const a = savingsAccounts;
  return sql`${SETTLED_ON} >= (select coalesce(${a.startDate}, (${a.createdAt} at time zone 'Asia/Taipei')::date) from ${a} where ${a.id} = ${side})`;
}

/** 一個帳戶一段時間的合計 金額都是正數 只有調整帶正負號 */
type FlowRow = { accountId: number; period: string; income: number; expense: number; transferIn: number; transferOut: number; adjust: number };

// union 的兩邊欄位要一樣 沒有的那幾項補 0
const ZERO = sql<number>`0`.mapWith(Number);

/**
 * 轉出算 account_id 轉入算 counter_account_id 兩邊用 union all 一次查完再合起來
 * period 例如月份或日期 filter 給兩邊加一樣的條件
 */
async function flowsBy(executor: Executor, period: SQL<string> | typeof t.date, filter: (side: FlowSide) => SQL | undefined): Promise<FlowRow[]> {
  const outgoing = executor
    .select({ accountId: t.accountId, period, income: sumOf("income"), expense: sumOf("expense"), transferOut: sumOf("transfer"), adjust: sumOf("adjust"), transferIn: ZERO })
    .from(t)
    .where(filter(t.accountId))
    .groupBy(t.accountId, period);
  // 轉帳一定有轉入的帳戶 資料庫的 check 擋著
  const incoming = executor
    .select({ accountId: sql<number>`${t.counterAccountId}`.mapWith(Number), period, income: ZERO, expense: ZERO, transferOut: ZERO, adjust: ZERO, transferIn: sql<number>`sum(${t.amount})`.mapWith(Number) })
    .from(t)
    .where(and(eq(t.kind, "transfer"), filter(t.counterAccountId)))
    .groupBy(t.counterAccountId, period);
  const rows = await outgoing.unionAll(incoming);

  const flows = new Map<string, FlowRow>();
  for (const row of rows) {
    const key = `${row.accountId}|${row.period}`;
    const flow = flows.get(key);
    if (!flow) {
      flows.set(key, { ...row });
      continue;
    }
    flow.income += row.income;
    flow.expense += row.expense;
    flow.transferIn += row.transferIn;
    flow.transferOut += row.transferOut;
    flow.adjust += row.adjust;
  }
  return [...flows.values()].sort((a, b) => a.period.localeCompare(b.period) || a.accountId - b.accountId);
}

const MONTH = sql<string>`to_char(${t.date}, 'YYYY-MM')`;
const SETTLED_MONTH = sql<string>`to_char(${SETTLED_ON}, 'YYYY-MM')`;

/**
 * 只有算進餘額的紀錄 開始記帳以前的不算 見 countsInBalance 還沒交割的也不算
 * 更新餘額時只算一個帳戶 而且要在交易裡讀
 */
export async function monthFlows(executor: Executor, userId: string, today: DateKey, accountId?: number): Promise<AccountMonthFlow[]> {
  const flows = await flowsBy(executor, SETTLED_MONTH, (side) => and(eq(t.userId, userId), accountId === undefined ? undefined : eq(side, accountId), countsInBalance(side), lte(SETTLED_ON, today)));
  return flows.map(({ period, ...flow }) => ({ ...flow, month: period }));
}

/** 每個帳戶每月一列 用來算餘額 資料量是帳戶數乘月數 彙總交給 lib */
export async function accountMonthFlows(userId: string, today: DateKey): Promise<AccountMonthFlow[]> {
  return monthFlows(db(), userId, today);
}

/** 存款那一邊 買進是轉出的帳戶 賣出與定期定額的退款是轉入的帳戶 */
export type PendingSettlement = { accountId: number; date: DateKey; amount: number };

/** 還沒交割的買賣與退款 同一個帳戶同一天加起來 扣款是負的 入帳是正的 */
export async function pendingSettlements(userId: string, today: DateKey): Promise<PendingSettlement[]> {
  const cashAccount = sql<number>`case when ${t.shares} > 0 then ${t.accountId} else ${t.counterAccountId} end`;
  const signed = sql<number>`sum(case when ${t.shares} > 0 then -${t.amount} else ${t.amount} end)`.mapWith(Number);
  const rows = await db()
    .select({ accountId: cashAccount, date: sql<string>`${t.settleDate}`, amount: signed })
    .from(t)
    .where(and(eq(t.userId, userId), isNotNull(t.settleDate), gt(t.settleDate, today)))
    .groupBy(cashAccount, t.settleDate)
    .orderBy(asc(t.settleDate), asc(cashAccount));
  return rows.map((row) => ({ ...row, accountId: Number(row.accountId) }));
}

/** 資產走勢上標出的買賣 照成交日 持股刪掉了就沒有代號 不列 */
export type TradeDay = { date: DateKey; symbol: string; shares: number };

export async function tradeDays(userId: string, since: DateKey): Promise<TradeDay[]> {
  const rows = await db()
    .select({ date: t.date, symbol: savingsHoldings.symbol, shares: t.shares })
    .from(t)
    .innerJoin(savingsHoldings, eq(savingsHoldings.id, t.holdingId))
    .where(and(eq(t.userId, userId), isNotNull(t.shares), gte(t.date, since)))
    .orderBy(asc(t.date), asc(t.id));
  return rows.flatMap((row) => (row.shares === null ? [] : [{ date: row.date, symbol: row.symbol, shares: row.shares }]));
}

/**
 * 投資頁每月回顧的買賣 照成交日新的在前 since 當天也算
 * 持股刪掉後紀錄留著 代號與名稱是 null 賣出的已實現損益才不會不見
 */
export async function tradeRecords(userId: string, since: DateKey): Promise<TradeRecord[]> {
  const h = savingsHoldings;
  const rows = await db()
    .select({ id: t.id, date: t.date, symbol: h.symbol, name: h.name, shares: t.shares, amount: t.amount, costChange: t.costChange })
    .from(t)
    .leftJoin(h, and(eq(h.id, t.holdingId), eq(h.userId, userId)))
    .where(and(eq(t.userId, userId), isNotNull(t.shares), isNotNull(t.costChange), gte(t.date, since)))
    .orderBy(desc(t.date), desc(t.id));
  return rows.flatMap(({ shares, costChange, ...row }) => (shares === null || costChange === null ? [] : [{ ...row, shares, costChange }]));
}

/** 最早有紀錄的月份 紀錄頁的月份選單用 開始記帳以前補記的也算 沒有紀錄是 null */
export async function earliestRecordMonth(userId: string): Promise<MonthKey | null> {
  const [row] = await db()
    .select({ earliest: min(t.date) })
    .from(t)
    .where(eq(t.userId, userId));
  return row?.earliest ? dateToMonth(row.earliest) : null;
}

/**
 * 每個帳戶每天一列 since 到 today 資產走勢只要最近 90 天 買賣算在交割日
 * 開始記帳以前的也在裡面 用法是從目前的餘額往回扣 那天以前的日子才扣得回去
 */
export async function accountDayFlows(userId: string, since: DateKey, today: DateKey): Promise<AccountDayFlow[]> {
  const day = sql<string>`${SETTLED_ON}::text`;
  const flows = await flowsBy(db(), day, () => and(eq(t.userId, userId), gte(SETTLED_ON, since), lte(SETTLED_ON, today)));
  return flows.map(({ period, ...flow }) => ({ ...flow, date: period }));
}

/** 信用卡每天的流量 since 當天也算 帳單只要看上次結帳日之後 */
export async function cardDailyFlows(userId: string, since: DateKey): Promise<AccountDayFlow[]> {
  const cards = db()
    .select({ id: savingsAccounts.id })
    .from(savingsAccounts)
    .where(and(eq(savingsAccounts.userId, userId), eq(savingsAccounts.kind, "credit")));
  const flows = await flowsBy(db(), t.date, (side) => and(eq(t.userId, userId), gte(t.date, since), inArray(side, cards)));
  return flows.map(({ period, ...flow }) => ({ ...flow, date: period }));
}

/** 每個分類每月一列 只有收入與支出 */
export async function categoryMonthTotals(userId: string): Promise<CategoryMonthTotal[]> {
  const rows = await db()
    .select({ categoryId: t.categoryId, kind: t.kind, month: MONTH, amount: sql<number>`sum(${t.amount})`.mapWith(Number) })
    .from(t)
    .where(and(eq(t.userId, userId), inArray(t.kind, ["income", "expense"])))
    .groupBy(t.categoryId, t.kind, MONTH)
    .orderBy(asc(MONTH));
  return rows.map((row) => ({ ...row, kind: row.kind as CategoryKind }));
}
