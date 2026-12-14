import "server-only";
import { and, asc, eq, getTableColumns, inArray } from "drizzle-orm";
import { db, type Executor } from "@/core/db";
import { coreUsers } from "@/core/db/schema";
import { activeOwnerOf, lockUserRow } from "@/core/db/users";
import { logError } from "@/core/errors";
import { isSerialId } from "@/core/ids";
import { savingsAccounts, savingsCategories, savingsHoldings, savingsRecurring, savingsTransactions, type SavingsRecurring, type SavingsTransaction } from "../data/schema";
import { MIN_DATE, latestOf, taipeiToday, type DateKey } from "../lib/dates";
import { accountIdsOf, accountStartDate } from "../lib/ledger";
import { monthToDate } from "../lib/month";
import { dueMonths, occurrenceDate } from "../lib/recurring";
import { parseConfirmFields, parseOccurrenceFields, parseRecurringFields, type RecurringFieldName, type RecurringInput } from "../lib/recurring-fields";
import { NOT_FOUND } from "../lib/validation";
import { pruneCardBills } from "./cards";
import { NOT_CONFIRM_MODE, PAY_FROM_NOT_DEPOSIT, PERIOD_DONE, RECURRING_INACTIVE, RULE_CHANGED, SALARY_INTO_CREDIT, SHARES_REQUIRED, SavingsUserError } from "./errors";
import { lockOwnHolding, recordBuy } from "./holdings";
import { sendDueNotices } from "./notices";
import { claimMonth, lockOwnRule, requireOldestPending } from "./periods";
import { checkEntryReferences, heldInvestmentIds, ownAccounts, rejectHeldInvestments, requireAccount, valid } from "./shared";

/** 表單的原始字串 交給 lib 解析 定期定額送 regular 或帶 holdingId 的 transfer */
export type RecurringFields = Record<RecurringFieldName, string>;

/**
 * period 是 YYYY-MM amount 是實際的金額 定期定額是先扣的那筆
 * shares cost settleDate refundDate 只有定期定額用 舊的視窗沒有成交金額與退款日
 */
export type ConfirmFields = { ruleId: string; period: string; amount: string; cost?: string; date: string; settleDate?: string; refundDate?: string; note: string; shares: string };
type SkipFields = { ruleId: string; period: string };

const own = (userId: string, id: number) => and(eq(savingsRecurring.id, id), eq(savingsRecurring.userId, userId));

/** 照每月的日期排 像一份月曆 */
export async function listRecurring(userId: string): Promise<SavingsRecurring[]> {
  return db().select().from(savingsRecurring).where(eq(savingsRecurring.userId, userId)).orderBy(asc(savingsRecurring.dayOfMonth), asc(savingsRecurring.id));
}

/**
 * 定期定額的轉入帳戶照那一檔所在的投資帳戶 不信任表單送來的
 * 扣款帳戶要是存款帳戶 薪水不能入帳到信用卡
 */
async function resolveRule(userId: string, input: RecurringInput): Promise<RecurringInput> {
  let resolved = input;
  if (input.holdingId !== null) {
    const [holding] = await db()
      .select({ accountId: savingsHoldings.accountId })
      .from(savingsHoldings)
      .where(and(eq(savingsHoldings.id, input.holdingId), eq(savingsHoldings.userId, userId)));
    if (!holding) throw new SavingsUserError(NOT_FOUND.holding);
    resolved = { ...input, counterAccountId: holding.accountId };
  }
  if (resolved.holdingId !== null || resolved.allocate) {
    const account = (await ownAccounts(db(), userId, [resolved.accountId])).get(resolved.accountId);
    if (account && resolved.holdingId !== null && account.kind !== "deposit") throw new SavingsUserError(PAY_FROM_NOT_DEPOSIT);
    if (account && resolved.allocate && account.kind === "credit") throw new SavingsUserError(SALARY_INTO_CREDIT);
  }
  return resolved;
}

/** 從建立的那天起算 之前的日期不算 */
export async function createRecurring(userId: string, fields: RecurringFields, now = new Date()): Promise<SavingsRecurring> {
  const input = await resolveRule(userId, valid(parseRecurringFields(fields)));
  await checkEntryReferences(db(), userId, input);
  const [rule] = await db()
    .insert(savingsRecurring)
    .values({ ...input, userId, createdAt: now })
    .returning();
  return rule;
}

/** 建立時間與游標不變 改日期或間隔不會重來已經處理過的期別 */
export async function updateRecurring(userId: string, id: number, fields: RecurringFields): Promise<SavingsRecurring> {
  const [existing] = isSerialId(id)
    ? await db().select({ accountId: savingsRecurring.accountId, counterAccountId: savingsRecurring.counterAccountId }).from(savingsRecurring).where(own(userId, id))
    : [];
  if (!existing) throw new SavingsUserError(NOT_FOUND.recurring);
  const input = await resolveRule(userId, valid(parseRecurringFields(fields)));
  await checkEntryReferences(db(), userId, input, [existing.accountId, existing.counterAccountId]);
  const [rule] = await db().update(savingsRecurring).set(input).where(own(userId, id)).returning();
  if (!rule) throw new SavingsUserError(NOT_FOUND.recurring);
  return rule;
}

export async function setRecurringActive(userId: string, id: number, active: boolean): Promise<void> {
  const updated = isSerialId(id) ? await db().update(savingsRecurring).set({ active }).where(own(userId, id)).returning({ id: savingsRecurring.id }) : [];
  if (updated.length === 0) throw new SavingsUserError(NOT_FOUND.recurring);
}

/** 已經記的紀錄留著 recurring_id 改成 null 回傳有沒有刪到 */
export async function deleteRecurring(userId: string, id: number): Promise<boolean> {
  if (!isSerialId(id)) return false;
  const deleted = await db().delete(savingsRecurring).where(own(userId, id)).returning({ id: savingsRecurring.id });
  return deleted.length > 0;
}

type RuleParents = Pick<SavingsRecurring, "userId" | "accountId" | "counterAccountId" | "categoryId" | "holdingId">;

const sameParents = (rule: RuleParents, parents: RuleParents) =>
  rule.accountId === parents.accountId && rule.counterAccountId === parents.counterAccountId && rule.categoryId === parents.categoryId && rule.holdingId === parents.holdingId;

const parentColumns = {
  userId: savingsRecurring.userId,
  accountId: savingsRecurring.accountId,
  counterAccountId: savingsRecurring.counterAccountId,
  categoryId: savingsRecurring.categoryId,
  holdingId: savingsRecurring.holdingId,
};

/** key share 只擋刪除分類 刪除分類時的連帶修改會等它 */
async function lockCategory(tx: Executor, id: number): Promise<void> {
  await tx.select({ id: savingsCategories.id }).from(savingsCategories).where(eq(savingsCategories.id, id)).for("key share");
}

/**
 * 確認時寫一筆紀錄並推游標 定期定額走買進
 * 鎖的順序跟刪除的連帶刪改一樣 不會 deadlock
 */
export async function confirmOccurrence(userId: string, fields: ConfirmFields, now = new Date()): Promise<{ rule: SavingsRecurring; transaction: SavingsTransaction }> {
  const today = taipeiToday(now);
  const input = valid(parseConfirmFields({ ...fields, cost: fields.cost ?? "", settleDate: fields.settleDate ?? "", refundDate: fields.refundDate ?? "" }, today));
  const [parents] = await db().select(parentColumns).from(savingsRecurring).where(own(userId, input.ruleId));
  if (!parents) throw new SavingsUserError(NOT_FOUND.recurring);

  return db().transaction(async (tx) => {
    await lockUserRow(tx, userId, "key share");
    const accounts = await ownAccounts(tx, userId, accountIdsOf(parents), "share");
    if (parents.categoryId !== null) await lockCategory(tx, parents.categoryId);
    const holding = parents.holdingId === null ? null : await lockOwnHolding(tx, userId, parents.holdingId);
    const rule = await lockOwnRule(tx, userId, input.ruleId);
    // 鎖父列之後被改到別的帳戶 剛鎖的就不是它現在用的 請使用者重來
    if (!sameParents(rule, parents)) throw new SavingsUserError(RULE_CHANGED);
    if (rule.mode !== "confirm") throw new SavingsUserError(NOT_CONFIRM_MODE);
    if (!rule.active) throw new SavingsUserError(RECURRING_INACTIVE);
    requireOldestPending(rule, input.period, today);
    for (const id of accountIdsOf(rule)) requireAccount(accounts, id, true);
    if (holding === null && rule.counterAccountId !== null) await rejectHeldInvestments(tx, userId, accountIdsOf(rule));

    let transaction: SavingsTransaction;
    if (holding !== null) {
      if (holding.accountId !== rule.counterAccountId) throw new SavingsUserError(RULE_CHANGED);
      if (input.buy === null) throw new SavingsUserError(SHARES_REQUIRED);
      ({ transaction } = await recordBuy(tx, userId, {
        holding,
        cashAccountId: rule.accountId,
        shares: input.buy.shares,
        amount: input.amount,
        cost: input.buy.cost,
        date: input.date,
        settleDate: input.buy.settleDate,
        refund: input.buy.refund,
        note: input.note,
        recurring: { ruleId: rule.id, period: input.period },
      }));
    } else {
      [transaction] = await tx
        .insert(savingsTransactions)
        .values({
          userId,
          kind: rule.kind,
          accountId: rule.accountId,
          counterAccountId: rule.counterAccountId,
          categoryId: rule.categoryId,
          amount: input.amount,
          date: input.date,
          note: input.note ?? rule.note ?? rule.name,
          recurringId: rule.id,
          recurringPeriod: monthToDate(input.period),
        })
        .returning();
    }
    if (!(await claimMonth(tx, rule.id, input.period))) throw new SavingsUserError(PERIOD_DONE);
    return { rule, transaction };
  });
}

/** 只推游標不寫紀錄 跟確認一樣要照順序 停用的也不能處理 */
export async function skipOccurrence(userId: string, fields: SkipFields, now = new Date()): Promise<SavingsRecurring> {
  const today = taipeiToday(now);
  const input = valid(parseOccurrenceFields(fields));
  return db().transaction(async (tx) => {
    const rule = await lockOwnRule(tx, userId, input.ruleId);
    if (rule.mode !== "confirm") throw new SavingsUserError(NOT_CONFIRM_MODE);
    if (!rule.active) throw new SavingsUserError(RECURRING_INACTIVE);
    // 鎖了這一條之後只讀不鎖帳戶 刪除帳戶的連帶刪除要等的鎖才不會繞一圈
    const accounts = await ownAccounts(tx, userId, accountIdsOf(rule));
    for (const id of accountIdsOf(rule)) requireAccount(accounts, id, true);
    requireOldestPending(rule, input.period, today);
    if (!(await claimMonth(tx, rule.id, input.period))) throw new SavingsUserError(PERIOD_DONE);
    return rule;
  });
}

/** held 是碰到有持股的投資帳戶而略過的一般轉帳 */
type PostResult = { posted: number; skipped: number; held: number };
const NOTHING: PostResult = { posted: 0, skipped: 0, held: 0 };

/**
 * 刪除使用者 帳戶或分類時會先鎖它再改固定收支 這裡也先鎖父列 反了會 deadlock
 * for key share 只擋刪除 不擋同時記帳
 */
async function lockParents(tx: Executor, parents: RuleParents): Promise<{ id: number; active: boolean; createdAt: Date; startDate: DateKey | null }[]> {
  await lockUserRow(tx, parents.userId, "key share");
  const accounts = await tx
    .select({ id: savingsAccounts.id, active: savingsAccounts.active, createdAt: savingsAccounts.createdAt, startDate: savingsAccounts.startDate })
    .from(savingsAccounts)
    .where(and(eq(savingsAccounts.userId, parents.userId), inArray(savingsAccounts.id, accountIdsOf(parents))))
    .orderBy(asc(savingsAccounts.id))
    .for("key share");
  if (parents.categoryId !== null) await lockCategory(tx, parents.categoryId);
  return accounts;
}

/**
 * 一條一個交易 失敗時游標跟紀錄一起退回 明天再補
 * 要確認的不記 停用時略過往前推 恢復後才不會跳出一堆
 */
async function postRule(ruleId: number, today: DateKey): Promise<PostResult> {
  return db().transaction(async (tx): Promise<PostResult> => {
    const [parents] = await tx.select(parentColumns).from(savingsRecurring).where(eq(savingsRecurring.id, ruleId));
    if (!parents) return NOTHING;
    const accounts = await lockParents(tx, parents);
    // 鎖住這一條再算 同時跑兩次時第二次會看到已經記過的期別
    // 用的也是最新的金額與帳戶
    const [rule] = await tx
      .select(getTableColumns(savingsRecurring))
      .from(savingsRecurring)
      .innerJoin(coreUsers, activeOwnerOf(savingsRecurring.userId, "savings"))
      .where(eq(savingsRecurring.id, ruleId))
      .for("update", { of: savingsRecurring });
    // 鎖父列之後被改到別的帳戶或分類 剛鎖的就不是它現在用的
    // 這次不記也不往前推 下一次排程再補
    if (!rule || !sameParents(rule, parents)) return NOTHING;
    const months = dueMonths(rule, today);
    if (months.length === 0) return NOTHING;

    const usable = accounts.filter((account) => account.active).length === accountIdsOf(rule).length;
    if (!rule.active || !usable) {
      // 停用期間的期別跳過但往前推 恢復後才不會一次補記一堆
      await claimMonth(tx, rule.id, months[months.length - 1]);
      return { ...NOTHING, skipped: months.length };
    }
    if (rule.mode === "confirm") return NOTHING;
    // 錢不會算進持股的市值 照記會從總資產消失 丟錯的話每天都會再失敗一次
    if (rule.counterAccountId !== null && (await heldInvestmentIds(tx, rule.userId, accountIdsOf(rule))).size > 0) {
      await claimMonth(tx, rule.id, months[months.length - 1]);
      console.warn("[savings] 投資帳戶有持股 略過一般轉帳的固定收支", rule.id);
      return { ...NOTHING, held: months.length };
    }

    // 開始記帳以前的期別已經包含在起始餘額裡 記了也不算 跟停用一樣略過但往前推
    // 例如改到後來才建立的帳戶時之前的期別
    const start = latestOf(accounts.map(accountStartDate)) ?? MIN_DATE;
    const result = { ...NOTHING };
    for (const month of months) {
      if (!(await claimMonth(tx, rule.id, month))) continue;
      const date = occurrenceDate(rule, month);
      if (date < start) {
        result.skipped++;
        continue;
      }
      // 標上期別 這個月要做的事才對得到是哪一期記好的
      await tx.insert(savingsTransactions).values({
        userId: rule.userId,
        kind: rule.kind,
        accountId: rule.accountId,
        counterAccountId: rule.counterAccountId,
        categoryId: rule.categoryId,
        amount: rule.amount,
        date,
        note: rule.note ?? rule.name,
        recurringId: rule.id,
        recurringPeriod: monthToDate(month),
      });
      result.posted++;
    }
    return result;
  });
}

/**
 * 排程 savings:recurring 補記到今天該記的 寄到期通知 再清掉舊帳單
 * 回傳的摘要不含金額與名稱
 */
export async function postDueRecurring(now = new Date()): Promise<string> {
  const today = taipeiToday(now);
  // 擁有者停用時凍結 不記也不往前推 恢復後照常補記
  // 停用的固定收支也要看 才能把暫停期間的期別往前推
  const candidates = await db()
    .select({
      id: savingsRecurring.id,
      dayOfMonth: savingsRecurring.dayOfMonth,
      intervalMonths: savingsRecurring.intervalMonths,
      startMonth: savingsRecurring.startMonth,
      holidayRule: savingsRecurring.holidayRule,
      lastPostedMonth: savingsRecurring.lastPostedMonth,
      createdAt: savingsRecurring.createdAt,
    })
    .from(savingsRecurring)
    .innerJoin(coreUsers, activeOwnerOf(savingsRecurring.userId, "savings"))
    .orderBy(asc(savingsRecurring.id));

  const total: PostResult & { failed: number } = { ...NOTHING, failed: 0 };
  for (const candidate of candidates) {
    if (dueMonths(candidate, today).length === 0) continue;
    try {
      const result = await postRule(candidate.id, today);
      total.posted += result.posted;
      total.skipped += result.skipped;
      total.held += result.held;
    } catch (error) {
      total.failed++;
      // 只記錯誤種類與 id 不記金額 備註與錯誤原文
      logError("savings", "固定收支自動記帳失敗", error, candidate.id);
    }
  }
  const notices = await sendDueNotices(today);
  let pruned: number | null;
  try {
    pruned = await pruneCardBills();
  } catch (error) {
    pruned = null;
    logError("savings", "清理舊帳單失敗", error);
  }

  const parts = [`自動記帳 ${total.posted} 筆`];
  if (total.skipped > 0) parts.push(`略過 ${total.skipped} 筆（帳戶或固定收支已停用，或早於帳戶開始記帳）`);
  if (total.held > 0) parts.push(`略過 ${total.held} 筆轉帳（投資帳戶有持股，請改用買進或賣出）`);
  if (total.failed > 0) parts.push(`${total.failed} 個固定收支失敗（詳見伺服器 log）`);
  if (notices.sent > 0) parts.push(`通知 ${notices.sent} 則`);
  if (notices.failed > 0) parts.push(`${notices.failed} 則通知失敗（詳見伺服器 log）`);
  if (pruned === null) parts.push("清理舊帳單失敗（詳見伺服器 log）");
  else if (pruned > 0) parts.push(`清掉 ${pruned} 張舊帳單`);
  return parts.join("；");
}
