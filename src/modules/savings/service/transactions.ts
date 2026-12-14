import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { lockUserRow } from "@/core/db/users";
import { isSerialId, parseSerialId } from "@/core/ids";
import { savingsAccounts, savingsCardBills, savingsHoldings, savingsRecurring, savingsTransactions, type SavingsAccount, type SavingsTransaction } from "../data/schema";
import { taipeiToday, type DateKey } from "../lib/dates";
import { isPrepaidBuy, parseRefundDate, parseSettleDate, settleDateOf } from "../lib/holding-fields";
import type { TransactionKind } from "../lib/kinds";
import { accountBalances, accountIdsOf, balanceAdjustment } from "../lib/ledger";
import { MAX_AMOUNT } from "../lib/money";
import { dateToMonth, monthToDate } from "../lib/month";
import { isPeriodRecord, previousOccurrenceMonth, revertsPeriod } from "../lib/recurring";
import { parseBalanceFields, parseEntryFields } from "../lib/entry-fields";
import { parseSalaryFields } from "../lib/salary-fields";
import { NOT_FOUND, amountFromText, parseEntryDate, parseNote } from "../lib/validation";
import {
  ADJUST_NOT_EDITABLE,
  ADJUST_TOO_LARGE,
  BALANCE_HELD_INVESTMENT,
  BALANCE_NOT_FOR_CREDIT,
  BILL_ADJUST_NOT_EDITABLE,
  BILL_ROW_NOT_EDITABLE,
  INACTIVE_ACCOUNT,
  NOT_CONFIRM_MODE,
  NOT_INCOME_RULE,
  PERIOD_DONE,
  RECURRING_INACTIVE,
  SALARY_INTO_CREDIT,
  SALARY_TO_CREDIT,
  SavingsUserError,
  REFUND_NOT_EDITABLE,
  TRADE_NOT_EDITABLE,
} from "./errors";
import { monthFlows } from "./flows";
import { revertTrade } from "./holdings";
import { claimMonth, lockOwnRule, requireOldestPending } from "./periods";
import { checkEntryReferences, heldInvestmentIds, ownAccounts, rejectHeldInvestments, requireAccount, requireCategory, valid } from "./shared";

// userId 一律是登入者 別人的 id 當作不存在 now 讓測試固定今天

/**
 * kind 是 expense income 或 transfer
 * 轉帳要 counterAccountId 不能有分類 收支的分類可以留空
 */
/** settleDate 只有改買賣紀錄時用 沒帶就跟著日期重算 */
export type TransactionFields = { kind: string; accountId: string; counterAccountId: string; categoryId: string; amount: string; date: string; settleDate?: string; note: string };

/** actual 存款填餘額 沒有持股的投資帳戶填市值 */
type BalanceFields = { accountId: string; actual: string };

/** ruleId 與 period 是從待處理確認薪水那一期時帶的 YYYY-MM 臨時的獎金不帶 */
export type SalaryFields = {
  accountId: string;
  categoryId: string;
  amount: string;
  date: string;
  note: string;
  transfers: { accountId: string; amount: string }[];
  ruleId?: string;
  period?: string;
};

const SALARY_NOTE = "發薪分配";

const own = (userId: string, id: number) => and(eq(savingsTransactions.id, id), eq(savingsTransactions.userId, userId));

export async function addTransaction(userId: string, fields: TransactionFields, now = new Date()): Promise<SavingsTransaction> {
  const input = valid(parseEntryFields(fields, taipeiToday(now)));
  await checkEntryReferences(db(), userId, input);
  const [transaction] = await db()
    .insert(savingsTransactions)
    .values({ ...input, userId })
    .returning();
  return transaction;
}

/** 收支與轉帳之間可以互換 調整只能刪除不能修改 買賣只能改日期與備註 */
export async function updateTransaction(userId: string, id: number, fields: TransactionFields, now = new Date()): Promise<SavingsTransaction> {
  const [existing] = isSerialId(id)
    ? await db()
        .select({
          kind: savingsTransactions.kind,
          accountId: savingsTransactions.accountId,
          counterAccountId: savingsTransactions.counterAccountId,
          amount: savingsTransactions.amount,
          date: savingsTransactions.date,
          settleDate: savingsTransactions.settleDate,
          shares: savingsTransactions.shares,
          cardBillId: savingsTransactions.cardBillId,
          recurringId: savingsTransactions.recurringId,
          refundOfId: savingsTransactions.refundOfId,
        })
        .from(savingsTransactions)
        .where(own(userId, id))
    : [];
  if (!existing) throw new SavingsUserError(NOT_FOUND.transaction);
  if (existing.cardBillId !== null) return updateBillRow(userId, id, existing, fields, now);
  if (existing.refundOfId !== null) return updateRefund(userId, id, existing, fields);
  // 調整是用當時的實際餘額算出的差額 改金額就對不上了
  if (existing.kind === "adjust") throw new SavingsUserError(ADJUST_NOT_EDITABLE);
  if (existing.shares !== null) return updateTrade(userId, id, existing, fields, now);
  const input = valid(parseEntryFields(fields, taipeiToday(now)));
  await checkEntryReferences(db(), userId, input, [existing.accountId, existing.counterAccountId]);
  const [transaction] = await db().update(savingsTransactions).set(input).where(own(userId, id)).returning();
  if (!transaction) throw new SavingsUserError(NOT_FOUND.transaction);
  return transaction;
}

type TradeShape = { kind: TransactionKind; accountId: number; counterAccountId: number | null; amount: number; date: DateKey; settleDate: DateKey | null; shares: number | null; recurringId: number | null };

/** 表單送來的帳戶 金額與類型 跟原本一樣或沒送都可以 */
function changesLockedFields(existing: Pick<TradeShape, "kind" | "accountId" | "counterAccountId" | "amount">, fields: TransactionFields): boolean {
  const differs = (raw: string, value: number | string | null, parse: (raw: string) => number | string | null) => raw.trim() !== "" && parse(raw) !== value;
  return (
    differs(fields.kind, existing.kind, (raw) => raw.trim()) ||
    differs(fields.accountId, existing.accountId, parseSerialId) ||
    differs(fields.counterAccountId, existing.counterAccountId, parseSerialId) ||
    differs(fields.amount, existing.amount, (raw) => amountFromText(raw))
  );
}

/**
 * 金額 股數 帳戶跟持股的成本綁在一起 改了就對不上 只能改日期與備註
 * 退款的日期跟著買進的成交日
 */
async function updateTrade(userId: string, id: number, existing: TradeShape, fields: TransactionFields, now: Date): Promise<SavingsTransaction> {
  if (changesLockedFields(existing, fields)) throw new SavingsUserError(TRADE_NOT_EDITABLE);
  const date = valid(parseEntryDate(fields.date, taipeiToday(now)));
  const settleRaw = fields.settleDate ?? "";
  const buy = (existing.shares ?? 0) > 0;
  const prepay = isPrepaidBuy({ shares: existing.shares, recurring: existing.recurringId !== null, settleDate: existing.settleDate, date: existing.date });
  // 只改備註時留著原本的交割日 改了日期才照新的日期重算
  const settleDate = settleRaw.trim() === "" && date === existing.date ? existing.settleDate : valid(parseSettleDate(settleRaw, date, { prepay }));
  const note = valid(parseNote(fields.note));
  // 停用的帳戶也可以改 日期比開始記帳的那天早時只是不算進餘額
  return db().transaction(async (tx) => {
    const [transaction] = await tx.update(savingsTransactions).set({ date, settleDate, note }).where(own(userId, id)).returning();
    if (!transaction) throw new SavingsUserError(NOT_FOUND.transaction);
    // 只有定期定額的買進有退款
    if (buy && date !== existing.date) await followRefund(tx, userId, id, existing.date, date);
    return transaction;
  });
}

/**
 * 退款的日期跟著買進的成交日 退款日還是舊成交日的 T+2 或早於新的成交日時照新的重算
 * 自己改過的留著 剛好改成跟舊的 T+2 同一天時當成沒改過
 */
async function followRefund(tx: Executor, userId: string, buyId: number, from: DateKey, to: DateKey): Promise<void> {
  const t = savingsTransactions;
  const follows = sql`${t.settleDate} = ${settleDateOf(from)} or ${t.settleDate} < ${to}`;
  await tx
    .update(t)
    .set({ date: to, settleDate: sql`case when ${follows} then ${settleDateOf(to)} else ${t.settleDate} end` })
    .where(and(eq(t.userId, userId), eq(t.refundOfId, buyId)));
}

/** 定期定額多扣的退款 金額照成交金額算 只能改退款日與備註 */
async function updateRefund(userId: string, id: number, existing: Pick<TradeShape, "kind" | "accountId" | "counterAccountId" | "amount" | "date" | "settleDate">, fields: TransactionFields): Promise<SavingsTransaction> {
  if (changesLockedFields(existing, fields)) throw new SavingsUserError(REFUND_NOT_EDITABLE);
  const settleRaw = fields.settleDate ?? "";
  // 只改備註時留著原本的退款日 跟改買賣紀錄一樣
  const settleDate = settleRaw.trim() === "" ? existing.settleDate : valid(parseRefundDate(settleRaw, existing.date));
  const note = valid(parseNote(fields.note));
  const [transaction] = await db().update(savingsTransactions).set({ settleDate, note }).where(own(userId, id)).returning();
  if (!transaction) throw new SavingsUserError(NOT_FOUND.transaction);
  return transaction;
}

/**
 * 填帳單時補的那一筆照帳單算 金額 日期 帳戶改了就對不上
 * 只能改分類與備註 調整連備註都照帳單寫
 */
async function updateBillRow(userId: string, id: number, existing: { kind: TransactionKind; accountId: number; amount: number; date: string }, fields: TransactionFields, now: Date): Promise<SavingsTransaction> {
  if (existing.kind !== "expense") throw new SavingsUserError(BILL_ADJUST_NOT_EDITABLE);
  const input = valid(parseEntryFields(fields, taipeiToday(now)));
  if (input.kind !== "expense" || input.accountId !== existing.accountId || input.amount !== existing.amount || input.date !== existing.date) throw new SavingsUserError(BILL_ROW_NOT_EDITABLE);
  if (input.categoryId !== null) await requireCategory(db(), userId, input.categoryId, "expense");
  const [transaction] = await db().update(savingsTransactions).set({ categoryId: input.categoryId, note: input.note }).where(own(userId, id)).returning();
  if (!transaction) throw new SavingsUserError(NOT_FOUND.transaction);
  return transaction;
}

/**
 * 買賣紀錄把持股還原 確認來的退回游標 自動記的不退
 * 帳單補的那一筆連帳單一起刪
 */
export async function deleteTransaction(userId: string, id: number): Promise<boolean> {
  if (!isSerialId(id)) return false;
  const [existing] = await db()
    .select({
      accountId: savingsTransactions.accountId,
      counterAccountId: savingsTransactions.counterAccountId,
      holdingId: savingsTransactions.holdingId,
      recurringId: savingsTransactions.recurringId,
      cardBillId: savingsTransactions.cardBillId,
    })
    .from(savingsTransactions)
    .where(own(userId, id));
  if (!existing) return false;
  if (existing.holdingId === null && existing.recurringId === null && existing.cardBillId === null) {
    const deleted = await db().delete(savingsTransactions).where(own(userId, id)).returning({ id: savingsTransactions.id });
    return deleted.length > 0;
  }

  return db().transaction(async (tx) => {
    // 跟刪除帳號 帳戶 持股 固定收支的連帶刪改同一個順序 最後才刪紀錄
    await lockUserRow(tx, userId, "key share");
    await ownAccounts(tx, userId, accountIdsOf(existing), "share");
    const [holding] = existing.holdingId === null ? [] : await tx.select().from(savingsHoldings).where(and(eq(savingsHoldings.id, existing.holdingId), eq(savingsHoldings.userId, userId))).for("update");
    const [rule] = existing.recurringId === null ? [] : await tx.select().from(savingsRecurring).where(and(eq(savingsRecurring.id, existing.recurringId), eq(savingsRecurring.userId, userId))).for("update");
    const [bill] =
      existing.cardBillId === null
        ? []
        : await tx
            .select({ id: savingsCardBills.id })
            .from(savingsCardBills)
            .where(and(eq(savingsCardBills.id, existing.cardBillId), eq(savingsCardBills.userId, userId)))
            .for("update");
    // 連按兩次時第二次刪不到 就不會還原兩次
    const [deleted] = await tx.delete(savingsTransactions).where(own(userId, id)).returning();
    if (!deleted) return false;
    if (holding && deleted.holdingId === holding.id && deleted.shares !== null) await revertTrade(tx, holding, deleted);
    // 薪水分出去的轉帳也標了這一期 刪掉其中一筆不代表這一期沒確認
    if (rule && deleted.recurringId === rule.id && isPeriodRecord(deleted, rule)) {
      // 收入刪了 分出去的轉帳也一起刪 不然再確認一次會多一份
      if (rule.allocate) {
        const sameRun = and(eq(savingsTransactions.userId, userId), eq(savingsTransactions.recurringId, rule.id), eq(savingsTransactions.recurringPeriod, deleted.recurringPeriod), eq(savingsTransactions.kind, "transfer"));
        await tx.delete(savingsTransactions).where(sameRun);
      }
      if (revertsPeriod(deleted, rule)) {
        const previous = previousOccurrenceMonth(rule, dateToMonth(deleted.recurringPeriod));
        await tx
          .update(savingsRecurring)
          .set({ lastPostedMonth: previous === null ? null : monthToDate(previous) })
          .where(eq(savingsRecurring.id, rule.id));
      }
    }
    // 補的那一筆刪掉就等於沒填這張帳單 待處理又會要填
    if (bill && deleted.cardBillId === bill.id) await tx.delete(savingsCardBills).where(eq(savingsCardBills.id, bill.id));
    return true;
  });
}

/** 差額記成一筆今天的調整 delta 是 0 時不寫入 */
export async function updateBalance(userId: string, fields: BalanceFields, now = new Date()): Promise<{ account: SavingsAccount; delta: number }> {
  const input = valid(parseBalanceFields(fields));
  return db().transaction(async (tx) => {
    // 先鎖帳戶再算餘額 連按兩次時第二次會等第一次寫完而算出差額 0
    // 新紀錄的外鍵檢查也會等這把鎖 不會算到一半多一筆
    const [account] = await tx
      .select()
      .from(savingsAccounts)
      .where(and(eq(savingsAccounts.id, input.accountId), eq(savingsAccounts.userId, userId)))
      .for("update");
    if (!account) throw new SavingsUserError(NOT_FOUND.account);
    if (!account.active) throw new SavingsUserError(INACTIVE_ACCOUNT);
    // 信用卡的未繳由刷卡與繳款決定 有持股的市值照股價算 調整都對不上
    if (account.kind === "credit") throw new SavingsUserError(BALANCE_NOT_FOR_CREDIT);
    if (account.kind === "investment" && (await heldInvestmentIds(tx, userId, [account.id])).size > 0) throw new SavingsUserError(BALANCE_HELD_INVESTMENT);

    // 還沒交割的買賣銀行還沒扣 照銀行的數字填才對得上
    const balance = accountBalances([account], await monthFlows(tx, userId, taipeiToday(now), account.id)).get(account.id)?.balance ?? account.openingBalance;
    const delta = balanceAdjustment(account.kind, balance, input.actual);
    if (delta !== 0) {
      if (Math.abs(delta) > MAX_AMOUNT) throw new SavingsUserError(ADJUST_TOO_LARGE);
      await tx.insert(savingsTransactions).values({ userId, kind: "adjust", accountId: account.id, amount: delta, date: taipeiToday(now) });
    }
    return { account, delta };
  });
}

/**
 * 薪水記成收入再轉到各帳戶 同一個交易
 * 從這個月要做的事確認時帶上期別 一起推游標
 */
export async function allocateSalary(userId: string, fields: SalaryFields, now = new Date()): Promise<{ income: SavingsTransaction; transfers: SavingsTransaction[]; remainder: number }> {
  const today = taipeiToday(now);
  // 只拿來限制行數與寫錯誤訊息 帳戶能不能用以交易裡鎖住後讀到的為準
  const names = await db().select({ id: savingsAccounts.id, name: savingsAccounts.name }).from(savingsAccounts).where(eq(savingsAccounts.userId, userId));
  const input = valid(parseSalaryFields(fields, today, new Map(names.map((row) => [row.id, row.name]))));
  return db().transaction(async (tx) => {
    // 任何一筆不行就全部不寫 不會只記了薪水沒分出去
    // 先鎖使用者再鎖帳戶 反了會跟刪除帳號互相等
    await lockUserRow(tx, userId, "key share");
    const accounts = await ownAccounts(
      tx,
      userId,
      [input.accountId, ...input.transfers.map((line) => line.accountId)],
      "share",
    );
    const receiving = requireAccount(accounts, input.accountId, true);
    if (receiving.kind === "credit") throw new SavingsUserError(SALARY_INTO_CREDIT);
    for (const line of input.transfers) {
      const destination = requireAccount(accounts, line.accountId, true);
      if (destination.kind === "credit") throw new SavingsUserError(SALARY_TO_CREDIT);
    }
    if (input.transfers.length > 0) await rejectHeldInvestments(tx, userId, [input.accountId, ...input.transfers.map((line) => line.accountId)]);
    if (input.categoryId !== null) await requireCategory(tx, userId, input.categoryId, "income", "key share");
    // 分類之後才鎖固定收支 跟刪除分類時的連帶修改同一個順序
    const rule = input.recurring === null ? null : await lockOwnRule(tx, userId, input.recurring.ruleId);
    if (rule !== null && input.recurring !== null) {
      if (rule.kind !== "income") throw new SavingsUserError(NOT_INCOME_RULE);
      if (rule.mode !== "confirm") throw new SavingsUserError(NOT_CONFIRM_MODE);
      if (!rule.active) throw new SavingsUserError(RECURRING_INACTIVE);
      requireOldestPending(rule, input.recurring.period, today);
    }

    // 轉帳也標上是哪一期 刪掉那一期的收入時才找得到一起刪
    const period = { recurringId: rule?.id ?? null, recurringPeriod: input.recurring === null ? null : monthToDate(input.recurring.period) };
    const [income] = await tx
      .insert(savingsTransactions)
      .values({ userId, kind: "income", accountId: input.accountId, categoryId: input.categoryId, amount: input.amount, date: input.date, note: input.note, ...period })
      .returning();
    const transfers =
      input.transfers.length === 0
        ? []
        : await tx
            .insert(savingsTransactions)
            .values(input.transfers.map((line) => ({ userId, kind: "transfer" as const, accountId: input.accountId, counterAccountId: line.accountId, amount: line.amount, date: input.date, note: SALARY_NOTE, ...period })))
            .returning();
    transfers.sort((a, b) => a.id - b.id);
    if (rule !== null && input.recurring !== null && !(await claimMonth(tx, rule.id, input.recurring.period))) throw new SavingsUserError(PERIOD_DONE);
    return { income, transfers, remainder: input.amount - transfers.reduce((total, transfer) => total + transfer.amount, 0) };
  });
}
