import "server-only";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { changedPositions, integerById } from "@/core/db/reorder";
import { lockUserRow } from "@/core/db/users";
import { valueOrThrow, type Parsed } from "@/core/parsed";
import { savingsAccounts, savingsCategories, savingsHoldings } from "../data/schema";
import type { DateKey } from "../lib/dates";
import { accountsWithHoldings } from "../lib/holdings";
import { accountIdsOf } from "../lib/ledger";
import type { AccountKind, EntryKind } from "../lib/kinds";
import { moveInOrder, type Direction } from "../lib/order";
import { NOT_FOUND } from "../lib/validation";
import { CATEGORY_KIND_MISMATCH, HELD_INVESTMENT_TRANSFER, INACTIVE_ACCOUNT, SavingsUserError } from "./errors";

// userId 都是 Server Action 從 session 拿的登入者 別人的 id 一律當作不存在

export const valid = <T>(parsed: Parsed<T>): T => valueOrThrow(parsed, SavingsUserError);

const UNIQUE_VIOLATION = "23505";

/** drizzle 把資料庫錯誤包成 DrizzleQueryError 代碼在 cause 裡 */
function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current instanceof Object; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: unknown }).code === UNIQUE_VIOLATION) return true;
  }
  return false;
}

/**
 * 唯一索引擋下同名時改成看得懂的訊息
 * 同時送出的兩個請求只有資料庫擋得住 不能先查再寫
 */
export async function withUniqueName<T>(write: PromiseLike<T>, message: string): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation(error)) throw new SavingsUserError(message);
    throw error;
  }
}

/** drizzle 的 and 沒條件時是 undefined 空的 where 會碰到別人的資料 */
export const allOf = (...conditions: SQL[]): SQL => and(...conditions) as SQL;

type OrderedTable = typeof savingsAccounts | typeof savingsCategories | typeof savingsHoldings;

/** 新的一列排在最後 範圍裡最大的排序值加一 */
export function nextSortOrder(table: OrderedTable, scope: SQL): SQL {
  return sql`(select coalesce(max(${table.sortOrder}) + 1, 0) from ${table} where ${scope})`;
}

/**
 * 只在範圍裡找 別人的 id 找不到就不動
 * 整批重新編號 排序值重複的舊資料也順便整理成畫面上的順序
 */
export async function moveWithin(table: OrderedTable, userId: string, scope: SQL, id: number, direction: Direction): Promise<void> {
  await db().transaction(async (tx) => {
    // 先鎖使用者 兩個分頁同時排時一個一個來 才不會寫出重複的排序值
    await lockUserRow(tx, userId, "no key update");
    const rows = await tx.select({ id: table.id, sortOrder: table.sortOrder }).from(table).where(scope).orderBy(asc(table.sortOrder), asc(table.id));
    const order = moveInOrder(
      rows.map((row) => row.id),
      id,
      direction,
    );
    if (!order) return;
    const changed = changedPositions(order, new Map(rows.map((row) => [row.id, row.sortOrder])));
    if (changed.size > 0) await tx.update(table).set({ sortOrder: integerById(table.id, changed) }).where(and(scope, inArray(table.id, [...changed.keys()])));
  });
}

export type AccountRef = { id: number; name: string; kind: AccountKind; active: boolean; createdAt: Date; startDate: DateKey | null };

/**
 * 只找自己的帳戶 別人的 id 不在結果裡
 * share 在交易裡擋住同時停用帳戶 不擋新增紀錄的外鍵檢查 照 id 的順序鎖
 */
export async function ownAccounts(executor: Executor, userId: string, ids: number[], lock?: "share"): Promise<Map<number, AccountRef>> {
  if (ids.length === 0) return new Map();
  const query = executor
    .select({ id: savingsAccounts.id, name: savingsAccounts.name, kind: savingsAccounts.kind, active: savingsAccounts.active, createdAt: savingsAccounts.createdAt, startDate: savingsAccounts.startDate })
    .from(savingsAccounts)
    .where(and(eq(savingsAccounts.userId, userId), inArray(savingsAccounts.id, [...new Set(ids)])))
    .orderBy(asc(savingsAccounts.id));
  const rows = lock ? await query.for(lock) : await query;
  return new Map(rows.map((row) => [row.id, row]));
}

/** 別人的也當作找不到 requireActive 時停用的也擋 */
export function requireAccount(accounts: Map<number, AccountRef>, id: number, requireActive: boolean): AccountRef {
  const account = accounts.get(id);
  if (!account) throw new SavingsUserError(NOT_FOUND.account);
  if (requireActive && !account.active) throw new SavingsUserError(INACTIVE_ACCOUNT);
  return account;
}

/** 分類要是自己的 而且跟收支同一類 key share 在交易裡擋住同時刪除分類 */
export async function requireCategory(executor: Executor, userId: string, id: number, kind: EntryKind, lock?: "key share"): Promise<void> {
  const query = executor
    .select({ kind: savingsCategories.kind })
    .from(savingsCategories)
    .where(and(eq(savingsCategories.id, id), eq(savingsCategories.userId, userId)));
  const [category] = lock ? await query.for(lock) : await query;
  if (!category) throw new SavingsUserError(NOT_FOUND.category);
  if (category.kind !== kind) throw new SavingsUserError(CATEGORY_KIND_MISMATCH);
}

/** 有持股的投資帳戶市值照持股算 一般轉帳轉進轉出的錢會從總資產消失 */
export async function heldInvestmentIds(executor: Executor, userId: string, accountIds: number[]): Promise<Set<number>> {
  if (accountIds.length === 0) return new Set();
  const rows = await executor
    .select({ accountId: savingsHoldings.accountId })
    .from(savingsHoldings)
    .where(and(eq(savingsHoldings.userId, userId), inArray(savingsHoldings.accountId, [...new Set(accountIds)])));
  return accountsWithHoldings(rows);
}

/** 錢要經過買進或賣出 持股的成本與市值才會跟著變 */
export async function rejectHeldInvestments(executor: Executor, userId: string, accountIds: number[]): Promise<void> {
  if ((await heldInvestmentIds(executor, userId, accountIds)).size > 0) throw new SavingsUserError(HELD_INVESTMENT_TRANSFER);
}

/** 定期定額帶 holdingId 它的轉帳就是買進 */
type EntryReferences = { kind: EntryKind; accountId: number; counterAccountId: number | null; categoryId: number | null; holdingId?: number | null };

/**
 * 新用到的帳戶要啟用中 原本就用著的停用帳戶不擋 例如改舊紀錄的備註
 * 日期可以早於開始記帳的那天 那些紀錄不算進餘額
 */
export async function checkEntryReferences(executor: Executor, userId: string, input: EntryReferences, alreadyUsed: (number | null)[] = []): Promise<void> {
  const ids = accountIdsOf(input);
  const accounts = await ownAccounts(executor, userId, ids);
  for (const id of ids) requireAccount(accounts, id, !alreadyUsed.includes(id));
  if (input.categoryId !== null) await requireCategory(executor, userId, input.categoryId, input.kind);
  if (input.kind === "transfer" && !input.holdingId) await rejectHeldInvestments(executor, userId, ids);
}
