import "server-only";
import { and, asc, desc, eq, getTableColumns, gte, isNotNull, lt, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/core/db";
import { savingsAccounts, savingsCategories, savingsHoldings, savingsRecurring, savingsTransactions, type SavingsTransaction } from "../data/schema";
import type { ChecklistRecord } from "../lib/checklist";
import type { DateKey } from "../lib/dates";
import { addMonths, monthToDate, parseMonth, type MonthKey } from "../lib/month";

// 紀錄頁的清單與這個月要做的事對期別用的紀錄 只讀不寫

/**
 * recurring 是固定收支記的或確認的
 * holdingSymbol 在持股刪掉後是 null
 */
export type TransactionView = SavingsTransaction & {
  accountName: string;
  counterAccountName: string | null;
  categoryName: string | null;
  holdingSymbol: string | null;
  recurringName: string | null;
  recurring: boolean;
};

/** 日期新的在前 同一天時後建立的在前 */
export async function listMonthTransactions(userId: string, month: MonthKey): Promise<TransactionView[]> {
  // 格式不對的月份放進 SQL 會讓資料庫丟錯
  if (parseMonth(month) === null) return [];
  const counter = alias(savingsAccounts, "counter_account");
  const rows = await db()
    .select({
      ...getTableColumns(savingsTransactions),
      accountName: savingsAccounts.name,
      counterAccountName: counter.name,
      categoryName: savingsCategories.name,
      holdingSymbol: savingsHoldings.symbol,
      recurringName: savingsRecurring.name,
    })
    .from(savingsTransactions)
    .innerJoin(savingsAccounts, eq(savingsAccounts.id, savingsTransactions.accountId))
    .leftJoin(counter, eq(counter.id, savingsTransactions.counterAccountId))
    .leftJoin(savingsCategories, eq(savingsCategories.id, savingsTransactions.categoryId))
    .leftJoin(savingsHoldings, eq(savingsHoldings.id, savingsTransactions.holdingId))
    .leftJoin(savingsRecurring, eq(savingsRecurring.id, savingsTransactions.recurringId))
    .where(and(eq(savingsTransactions.userId, userId), gte(savingsTransactions.date, monthToDate(month)), lt(savingsTransactions.date, monthToDate(addMonths(month, 1)))))
    // 同一個交易建立的紀錄 created_at 一樣 例如發薪分配 建立順序要看 id
    .orderBy(desc(savingsTransactions.date), desc(savingsTransactions.id));
  return rows.map((row) => ({ ...row, recurring: row.recurringId !== null }));
}

/**
 * 固定收支記下的紀錄 since 以後記的 或期別在那之後的
 * 這個月要做的事拿它對每一期有沒有記好
 */
export async function recurringRecords(userId: string, since: DateKey): Promise<ChecklistRecord[]> {
  const t = savingsTransactions;
  const rows = await db()
    .select({ recurringId: t.recurringId, recurringPeriod: t.recurringPeriod, kind: t.kind, amount: t.amount, date: t.date })
    .from(t)
    .where(and(eq(t.userId, userId), isNotNull(t.recurringId), or(gte(t.date, since), gte(t.recurringPeriod, since))))
    .orderBy(asc(t.date), asc(t.id));
  return rows.flatMap(({ recurringId, ...row }) => (recurringId === null ? [] : [{ ...row, recurringId }]));
}
