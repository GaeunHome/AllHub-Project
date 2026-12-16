import { addDays, daysBetween, dueStatus, earliestOf, latestOf, type DateKey, type DueStatus } from "./dates";
import { shiftForHoliday } from "./holidays";
import type { AccountDayFlow } from "./ledger";
import { addMonths, dateToMonth, formatMonthShort } from "./month";
import { scheduledDate } from "./recurring";

// 不是每筆刷卡都有記 填帳單時跟紀錄的差額自動補一筆
// 沒有結帳日的卡 自己在帳戶頁填

type CardLike = { id: number; statementDay: number | null };

/** 帳單比紀錄多時補記的刷卡的備註 用結帳日的月份 跟銀行帳單的月份對得上 */
export function unrecordedNote(statementDate: DateKey): string {
  return `${formatMonthShort(dateToMonth(statementDate))}刷卡差額`;
}

/**
 * 填過的帳單 dueDate 照帳單填的存 遇假日還沒順延
 * 沒有結帳日的卡 statementDate 是填帳單那天
 */
export type CardStatement = { id: number; accountId: number; statementDate: DateKey; dueDate: DateKey; amount: number };

/** none 是不用列進待處理 needs-bill 是結帳了還沒填帳單 還不知道截止日 */
export type CardBillStatus = "none" | "needs-bill" | DueStatus;

/**
 * 還沒填帳單時 statementAmount 與 dueDate 是 null
 * dueDate 是順延後的 estimate 是照紀錄估的未繳
 */
export type CardBill = {
  accountId: number;
  owedNow: number;
  statementDate: DateKey | null;
  dueDate: DateKey | null;
  statementAmount: number | null;
  estimate: number;
  paid: number;
  remainingDue: number;
  needsBill: boolean;
  status: CardBillStatus;
  daysLeft: number | null;
  /** 結帳之後刷的 還沒算進任何一期 */
  unbilled: number;
};

/**
 * statementDate 是這次要填的那一期 沒有結帳日的卡是今天
 * dueDate 是帳單上印的日子 順延的那天由視窗自己算
 */
export type BillDefaults = { statementDate: DateKey; estimate: number; dueDate: DateKey };

/** 上次結帳日最多在一個多月前 往前 70 天一定涵蓋結帳後的紀錄 */
export const CARD_FLOW_DAYS = 70;

/** 截止日最晚是結帳後幾天 銀行多半是兩三週 再晚多半是打錯 */
export const MAX_DUE_DAYS = 60;

// 沒有上一張帳單也沒有舊的截止日設定時 先抓結帳後兩週多
const FALLBACK_DUE_DAYS = 15;

/** 嚴格早於今天 日子是結帳日的最近一天 今天結帳的帳單要明天才算出來 */
export function lastStatementDate(statementDay: number, today: DateKey): DateKey {
  const month = dateToMonth(today);
  const thisMonth = scheduledDate(month, statementDay);
  return thisMonth < today ? thisMonth : scheduledDate(addMonths(month, -1), statementDay);
}

/** 這次要填的那一期 有結帳日是上次結帳日 沒有的話填的那天就是結帳日 */
export function fillStatementDate(card: Pick<CardLike, "statementDay">, today: DateKey): DateKey {
  return card.statementDay === null ? today : lastStatementDate(card.statementDay, today);
}

/** 有結帳日的卡要是結帳日那天 沒有那天的月份是月底 */
export function isStatementDate(card: Pick<CardLike, "statementDay">, date: DateKey): boolean {
  return card.statementDay === null || scheduledDate(dateToMonth(date), card.statementDay) === date;
}

/** 截止日遇假日順延到下一個工作日 跟銀行一樣 已經順延過的不變 */
export function payableDueDate(dueDate: DateKey): DateKey {
  return shiftForHoliday(dueDate, "after");
}

// 結帳日之後第一個日子是 day 的日期 沒有那天的月份是月底
function nextDateOnDay(statementDate: DateKey, day: number): DateKey {
  const month = dateToMonth(statementDate);
  const thisMonth = scheduledDate(month, day);
  return thisMonth > statementDate ? thisMonth : scheduledDate(addMonths(month, 1), day);
}

const newest = <T extends CardStatement>(statements: readonly T[]): T | undefined =>
  statements.reduce<T | undefined>((latest, candidate) => (latest === undefined || candidate.statementDate > latest.statementDate || (candidate.statementDate === latest.statementDate && candidate.id > latest.id) ? candidate : latest), undefined);

/**
 * 帳單上會印的日子 不順延 同一期再填時是上次填的
 * 照上一張的截止日 還沒有帳單是結帳後 15 天
 */
export function defaultDueDate(statementDate: DateKey, statements: readonly CardStatement[]): DateKey {
  const same = statements.find((statement) => statement.statementDate === statementDate);
  if (same) return same.dueDate;
  const previous = newest(statements.filter((statement) => statement.statementDate < statementDate));
  return previous ? nextDateOnDay(statementDate, Number(previous.dueDate.slice(8, 10))) : addDays(statementDate, FALLBACK_DUE_DAYS);
}

// 某天之後的紀錄扣回去就是那天的未繳
function owedThrough(cardId: number, balance: number, flows: readonly AccountDayFlow[], date: DateKey): number {
  const later = flows.filter((flow) => flow.accountId === cardId && flow.date > date);
  return Math.max(0, later.reduce((net, flow) => net + flow.income + flow.transferIn + flow.adjust - flow.expense - flow.transferOut, 0) - balance);
}

/**
 * 帳單算到哪一天 之後轉進卡的才是這張帳單的繳款
 * 沒有結帳日的卡算到填帳單的前一天 當天繳的也算已繳
 */
export function billCutoff(card: Pick<CardLike, "statementDay">, statementDate: DateKey): DateKey {
  return card.statementDay === null ? addDays(statementDate, -1) : statementDate;
}

/**
 * 正的是少記的刷卡 負的是多記了
 * 帳單 0 時溢繳不算差額 銀行的帳單不會是負的
 */
export function billDifference(bill: number, balanceAtCutoff: number): number {
  const recordedOwed = 0 - balanceAtCutoff;
  return bill === 0 && recordedOwed < 0 ? 0 : bill - recordedOwed;
}

/** 繳清了就是 paid 不管有沒有過截止日 截止日遇假日順延 */
export function billStatus(bill: { amount: number; paid: number; dueDate: DateKey }, today: DateKey): "paid" | "unpaid" | "overdue" {
  if (bill.paid >= bill.amount) return "paid";
  return payableDueDate(bill.dueDate) < today ? "overdue" : "unpaid";
}

/** 每張帳單繳了多少 結帳日之後到下一張的結帳日為止 最新一張到現在 */
export function billPayments(
  card: Pick<CardLike, "statementDay">,
  statements: readonly CardStatement[],
  payments: readonly { date: DateKey; amount: number }[],
): { id: number; paid: number; lastPaidOn: DateKey | null }[] {
  const cutoffs = statements.map((statement) => billCutoff(card, statement.statementDate));
  return statements.map((statement, i) => {
    const from = cutoffs[i];
    // 下一張是結帳日比它晚的裡面最早的那張
    const until = earliestOf(cutoffs.filter((cutoff) => cutoff > from));
    const mine = payments.filter((payment) => payment.date > from && (until === null || payment.date <= until));
    return { id: statement.id, paid: mine.reduce((total, payment) => total + payment.amount, 0), lastPaidOn: latestOf(mine.map((payment) => payment.date)) };
  });
}

/**
 * flows 要涵蓋上次結帳日之後
 * 帶了 paid 就用它 沒有結帳日的卡最新一張可能早於 70 天的流量
 */
export function cardBill(card: CardLike, balance: number, flows: AccountDayFlow[], today: DateKey, statements: readonly (CardStatement & { paid?: number })[] = []): CardBill {
  const owedNow = Math.max(0, 0 - balance);
  const owedAt = (date: DateKey) => owedThrough(card.id, balance, flows, date);
  // 某天之後轉進卡的是繳款
  const paidAfter = (date: DateKey) => flows.filter((flow) => flow.accountId === card.id && flow.date > date).reduce((total, flow) => total + flow.transferIn, 0);

  const billed = (statement: CardStatement & { paid?: number }): CardBill => {
    const cutoff = billCutoff(card, statement.statementDate);
    const paid = statement.paid ?? paidAfter(cutoff);
    const remainingDue = Math.max(0, statement.amount - paid);
    const dueDate = payableDueDate(statement.dueDate);
    return {
      accountId: card.id,
      owedNow,
      statementDate: statement.statementDate,
      dueDate,
      statementAmount: statement.amount,
      estimate: owedAt(cutoff),
      paid,
      remainingDue,
      needsBill: false,
      status: remainingDue > 0 ? dueStatus(dueDate, today) : "none",
      daysLeft: daysBetween(today, dueDate),
      unbilled: Math.max(0, owedNow - remainingDue),
    };
  };
  // statementDate 是 null 的是沒有結帳日的卡還沒填過帳單 不用填也不列
  const unbilled = (statementDate: DateKey | null): CardBill => {
    const estimate = statementDate === null ? owedNow : owedAt(statementDate);
    const paid = statementDate === null ? 0 : paidAfter(statementDate);
    const needsBill = statementDate !== null;
    const remainingDue = Math.max(0, estimate - paid);
    // 從沒結帳過的卡 刷的都還沒出帳
    const unbilledNow = statementDate === null ? owedNow : Math.max(0, owedNow - remainingDue);
    return { accountId: card.id, owedNow, statementDate, dueDate: null, statementAmount: null, estimate, paid, remainingDue, needsBill, status: needsBill ? "needs-bill" : "none", daysLeft: null, unbilled: unbilledNow };
  };

  const own = statements.filter((statement) => statement.accountId === card.id);
  if (card.statementDay !== null) {
    const statementDate = lastStatementDate(card.statementDay, today);
    const statement = own.find((candidate) => candidate.statementDate === statementDate);
    return statement ? billed(statement) : unbilled(statementDate);
  }
  // 沒有結帳日的卡 最新一張就是這一期 繳清了也照它寫 直到填了下一張
  const latest = newest(own);
  return latest ? billed(latest) : unbilled(null);
}

/** 填帳單視窗的預設 金額照紀錄算到這一期的結帳日 截止日照 defaultDueDate */
export function billDefaults(card: CardLike, balance: number, flows: readonly AccountDayFlow[], today: DateKey, statements: readonly CardStatement[] = []): BillDefaults {
  const statementDate = fillStatementDate(card, today);
  const own = statements.filter((statement) => statement.accountId === card.id);
  return { statementDate, estimate: owedThrough(card.id, balance, flows, billCutoff(card, statementDate)), dueDate: defaultDueDate(statementDate, own) };
}

export type CardTotals = { due: number; unbilled: number };

/**
 * 使用者要的 未繳只算帳單 結帳後刷的另外算未出帳
 * 結帳了還沒填帳單的那一期照紀錄估 從沒結帳過的卡刷的都是未出帳
 */
export function cardTotals(bills: Iterable<Pick<CardBill, "statementDate" | "remainingDue" | "unbilled">>): CardTotals {
  let due = 0;
  let unbilled = 0;
  for (const bill of bills) {
    if (bill.statementDate !== null) due += bill.remainingDue;
    unbilled += bill.unbilled;
  }
  return { due, unbilled };
}
