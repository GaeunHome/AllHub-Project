import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { lockUserRow } from "@/core/db/users";
import { savingsAccounts, savingsCardBills, savingsTransactions, type SavingsAccount, type SavingsCardBill, type SavingsTransaction } from "../data/schema";
import { billCutoff, billDifference, billPayments, fillStatementDate, isStatementDate, lastStatementDate, type CardStatement } from "../lib/cards";
import { addDays, earliestOf, taipeiToday, type DateKey } from "../lib/dates";
import { accountStartDate, type AccountDayFlow } from "../lib/ledger";
import { MAX_AMOUNT } from "../lib/money";
import { checkBillDueDate, parseCardBillFields, parsePayCardFields } from "../lib/card-fields";
import { NOT_FOUND } from "../lib/validation";
import {
  BILL_DIFFERENCE_TOO_LARGE,
  CARD_BILL_NOT_CREDIT,
  INACTIVE_ACCOUNT,
  PAY_CARD_NOT_CREDIT,
  PAY_FROM_NOT_DEPOSIT,
  STATEMENT_BEFORE_START,
  STATEMENT_DAY_MISMATCH,
  SavingsUserError,
} from "./errors";
import { countsInBalance, flowsBy, ownAccounts, requireAccount, requireCategory, valid, type AccountRef } from "./shared";

// userId 一律是登入者 別人的 id 當作不存在
// 鎖的順序 使用者 帳戶 分類 帳單 最後才寫紀錄 跟刪除帳號與帳戶的連帶刪除一樣

/** billAmount 填了就一起填這一期的帳單 要一起填截止日 categoryId 是補記的刷卡的分類 */
export type PayCardFields = { cardId: string; fromAccountId: string; amount: string; date: string; billAmount?: string; dueDate?: string; categoryId?: string };
/** amount 與 dueDate 照銀行的帳單 statementDate 沒填是這一期 categoryId 是補記的刷卡的分類 */
export type CardBillFields = { cardId: string; amount: string; statementDate: string; dueDate: string; categoryId: string };

export const PAY_CARD_NOTE = "繳卡費";
// 從紀錄頁看得出這一筆是填帳單時補的
const UNRECORDED_NOTE = "未記錄的刷卡（帳單差額）";
const BILL_ADJUST_NOTE = "帳單差額";
// 帳戶詳情列最近幾張帳單 排程清掉更舊的
const KEPT_BILLS = 5;

/** paid 是這張帳單繳了多少 lastPaidOn 是最後一次繳款的日期 */
export type CardBillRecord = CardStatement & { paid: number; lastPaidOn: DateKey | null };

/** difference 正的是補記的刷卡 負的是記成調整的 0 是跟紀錄一樣 */
export type BillEntry = { bill: SavingsCardBill; card: CardRow; difference: number };

type CardRow = Pick<SavingsAccount, "id" | "name" | "kind" | "active" | "openingBalance" | "statementDay" | "createdAt" | "startDate">;

const t = savingsTransactions;

const cardColumns = {
  id: savingsAccounts.id,
  name: savingsAccounts.name,
  kind: savingsAccounts.kind,
  active: savingsAccounts.active,
  openingBalance: savingsAccounts.openingBalance,
  statementDay: savingsAccounts.statementDay,
  createdAt: savingsAccounts.createdAt,
  startDate: savingsAccounts.startDate,
};

/** 信用卡每天的流量 since 當天也算 帳單只要看上次結帳日之後 */
export async function cardDailyFlows(userId: string, since: DateKey): Promise<AccountDayFlow[]> {
  const cards = db().select({ id: savingsAccounts.id }).from(savingsAccounts).where(eq(savingsAccounts.kind, "credit"));
  const flows = await flowsBy(db(), t.date, (side) => and(eq(t.userId, userId), gte(t.date, since), inArray(side, cards)));
  return flows.map(({ period, ...flow }) => ({ ...flow, date: period }));
}

/** 每張卡最新 5 張 照結帳日新到舊 繳了多少看結帳後轉進卡的錢 */
export async function listCardBills(userId: string): Promise<CardBillRecord[]> {
  const rows = await db()
    .select({
      id: savingsCardBills.id,
      accountId: savingsCardBills.accountId,
      statementDate: savingsCardBills.statementDate,
      dueDate: savingsCardBills.dueDate,
      amount: savingsCardBills.amount,
      statementDay: savingsAccounts.statementDay,
    })
    .from(savingsCardBills)
    .innerJoin(savingsAccounts, eq(savingsAccounts.id, savingsCardBills.accountId))
    .where(eq(savingsCardBills.userId, userId))
    .orderBy(asc(savingsCardBills.accountId), desc(savingsCardBills.statementDate), desc(savingsCardBills.id));
  const kept = [...Map.groupBy(rows, (row) => row.accountId).values()].map((bills) => bills.slice(0, KEPT_BILLS));
  const earliest = earliestOf(kept.flat().map((row) => billCutoff(row, row.statementDate)));
  if (earliest === null) return [];

  const payments = await db()
    .select({ accountId: t.counterAccountId, date: t.date, amount: t.amount })
    .from(t)
    .where(and(eq(t.userId, userId), eq(t.kind, "transfer"), inArray(t.counterAccountId, kept.map((bills) => bills[0].accountId)), gt(t.date, earliest)));

  return kept.flatMap((bills) => {
    const statements = bills.map((row): CardStatement => ({ id: row.id, accountId: row.accountId, statementDate: row.statementDate, dueDate: row.dueDate, amount: row.amount }));
    const paid = new Map(billPayments(bills[0], statements, payments.filter((payment) => payment.accountId === bills[0].accountId)).map((row) => [row.id, row]));
    return statements.map((statement) => ({ ...statement, paid: paid.get(statement.id)?.paid ?? 0, lastPaidOn: paid.get(statement.id)?.lastPaidOn ?? null }));
  });
}

/** 鎖住自己的信用卡 擋住同時停用或刪除 */
async function lockCard(tx: Executor, userId: string, cardId: number): Promise<CardRow> {
  const [card] = await tx
    .select(cardColumns)
    .from(savingsAccounts)
    .where(and(eq(savingsAccounts.id, cardId), eq(savingsAccounts.userId, userId)))
    .for("share");
  if (!card) throw new SavingsUserError(NOT_FOUND.account);
  if (!card.active) throw new SavingsUserError(INACTIVE_ACCOUNT);
  if (card.kind !== "credit") throw new SavingsUserError(CARD_BILL_NOT_CREDIT);
  return card;
}

/** 沒指定是這一期 有結帳日的卡最早能填開始記帳時還沒繳的那一期 */
function billStatementDate(card: CardRow, statementDate: DateKey | null, today: DateKey): DateKey {
  if (statementDate === null) return fillStatementDate(card, today);
  if (!isStatementDate(card, statementDate)) throw new SavingsUserError(STATEMENT_DAY_MISMATCH);
  const start = accountStartDate(card);
  const earliest = card.statementDay === null ? start : lastStatementDate(card.statementDay, addDays(start, 1));
  if (statementDate < earliest) throw new SavingsUserError(STATEMENT_BEFORE_START);
  return statementDate;
}

/**
 * cutoff 那天結束時的餘額 目前的餘額扣回之後的紀錄 結帳日在開始記帳以前也算得出來
 * 補的那一筆要先刪掉再算 excluded 是這次繳的 結帳日當天或更早繳的不算進這一期
 */
async function balanceThrough(tx: Executor, userId: string, card: CardRow, cutoff: DateKey, excluded?: number): Promise<number> {
  // 每一筆 算進目前餘額的加上 cutoff 之後的扣回
  const net = (side: typeof t.accountId | typeof t.counterAccountId, signed: SQL) =>
    sql<number>`coalesce(sum((case when ${countsInBalance(side)} then ${signed} else 0 end) - (case when ${gt(t.date, cutoff)} then ${signed} else 0 end)), 0)`.mapWith(Number);
  const notExcluded = excluded === undefined ? undefined : or(ne(t.id, excluded), gt(t.date, cutoff));
  const [own] = await tx
    .select({ net: net(t.accountId, sql`case when ${t.kind} in ('expense', 'transfer') then 0 - ${t.amount} else ${t.amount} end`) })
    .from(t)
    .where(and(eq(t.userId, userId), eq(t.accountId, card.id), notExcluded));
  const [incoming] = await tx
    .select({ total: net(t.counterAccountId, sql`${t.amount}`) })
    .from(t)
    .where(and(eq(t.userId, userId), eq(t.kind, "transfer"), eq(t.counterAccountId, card.id), notExcluded));
  return card.openingBalance + own.net + incoming.total;
}

/**
 * 同一期再填先刪上次補的那一筆再重算 才不會補兩次
 * upsert 鎖住帳單 同時送兩次時第二次會等 順延是讀的時候算
 */
async function writeBill(
  tx: Executor,
  userId: string,
  card: CardRow,
  input: { amount: number; statementDate: DateKey | null; dueDate: DateKey; categoryId: number | null },
  today: DateKey,
  payment?: number,
): Promise<{ bill: SavingsCardBill; difference: number }> {
  const statementDate = billStatementDate(card, input.statementDate, today);
  const dueDate = valid(checkBillDueDate(statementDate, input.dueDate));
  const [bill] = await tx
    .insert(savingsCardBills)
    .values({ userId, accountId: card.id, statementDate, dueDate, amount: input.amount })
    .onConflictDoUpdate({ target: [savingsCardBills.accountId, savingsCardBills.statementDate], set: { amount: input.amount, dueDate } })
    .returning();
  await tx.delete(t).where(and(eq(t.userId, userId), eq(t.cardBillId, bill.id)));
  const difference = billDifference(input.amount, await balanceThrough(tx, userId, card, billCutoff(card, statementDate), payment));
  if (Math.abs(difference) > MAX_AMOUNT) throw new SavingsUserError(BILL_DIFFERENCE_TOO_LARGE);
  if (difference !== 0) {
    // 卡是這一期中間才開始記帳的 補的那一筆要算進目前餘額 不能早於開始記帳那天
    const start = accountStartDate(card);
    const date = statementDate < start ? start : statementDate;
    const fields = difference > 0 ? { kind: "expense" as const, categoryId: input.categoryId, amount: difference, note: UNRECORDED_NOTE } : { kind: "adjust" as const, amount: 0 - difference, note: BILL_ADJUST_NOTE };
    await tx.insert(t).values({ userId, accountId: card.id, date, cardBillId: bill.id, ...fields });
  }
  return { bill, difference };
}

/** 帳單金額跟紀錄算的結帳日未繳不一樣時 自動補一筆讓兩邊對得上 */
export async function enterCardBill(userId: string, fields: CardBillFields, now = new Date()): Promise<BillEntry> {
  const today = taipeiToday(now);
  const input = valid(parseCardBillFields(fields, today));
  return db().transaction(async (tx) => {
    await lockUserRow(tx, userId, "key share");
    const card = await lockCard(tx, userId, input.cardId);
    if (input.categoryId !== null) await requireCategory(tx, userId, input.categoryId, "expense", "key share");
    return { card, ...(await writeBill(tx, userId, card, input, today)) };
  });
}

/** 繳卡費是從存款帳戶轉到信用卡的一筆轉帳 帶了帳單金額就先填這一期的帳單 */
export async function payCard(
  userId: string,
  fields: PayCardFields,
  now = new Date(),
): Promise<{ transaction: SavingsTransaction; card: CardRow; from: AccountRef; bill: SavingsCardBill | null; difference: number }> {
  const today = taipeiToday(now);
  const input = valid(parsePayCardFields(fields, today));
  return db().transaction(async (tx) => {
    // 先鎖使用者再鎖帳戶 新紀錄的外鍵也要鎖使用者 反了會跟刪除帳號互相等
    await lockUserRow(tx, userId, "key share");
    const accounts = await ownAccounts(tx, userId, [input.cardId, input.fromAccountId], "share");
    const cardRef = requireAccount(accounts, input.cardId, true);
    if (cardRef.kind !== "credit") throw new SavingsUserError(PAY_CARD_NOT_CREDIT);
    const from = requireAccount(accounts, input.fromAccountId, true);
    if (from.kind !== "deposit") throw new SavingsUserError(PAY_FROM_NOT_DEPOSIT);
    const [card] = await tx.select(cardColumns).from(savingsAccounts).where(eq(savingsAccounts.id, cardRef.id));
    const categoryId = input.billAmount === null ? null : input.categoryId;
    if (categoryId !== null) await requireCategory(tx, userId, categoryId, "expense", "key share");
    const [transaction] = await tx
      .insert(t)
      .values({ userId, kind: "transfer", accountId: from.id, counterAccountId: card.id, amount: input.amount, date: input.date, note: PAY_CARD_NOTE })
      .returning();
    // 先寫繳款再算帳單 開始記帳以前在結帳後繳的才扣得回來 結帳日當天或更早繳的照舊不算進這一期
    const entry = input.billAmount === null || input.dueDate === null ? null : await writeBill(tx, userId, card, { amount: input.billAmount, statementDate: null, dueDate: input.dueDate, categoryId }, today, transaction.id);
    return { transaction, card, from, bill: entry?.bill ?? null, difference: entry?.difference ?? 0 };
  });
}

/** 每張卡只留最新 5 張 補的紀錄留著 card_bill_id 由外鍵改成 null 回傳刪了幾張 */
export async function pruneCardBills(): Promise<number> {
  const rows = await db()
    .select({ id: savingsCardBills.id, accountId: savingsCardBills.accountId })
    .from(savingsCardBills)
    .orderBy(asc(savingsCardBills.accountId), desc(savingsCardBills.statementDate), desc(savingsCardBills.id));
  const extra = [...Map.groupBy(rows, (row) => row.accountId).values()].flatMap((bills) => bills.slice(KEPT_BILLS).map((bill) => bill.id));
  if (extra.length === 0) return 0;
  const deleted = await db().delete(savingsCardBills).where(inArray(savingsCardBills.id, extra)).returning({ id: savingsCardBills.id });
  return deleted.length;
}
