import { parseSerialId } from "@/core/ids";
import { fail, ok, type Parsed } from "@/core/parsed";
import { addDays, parseDate, type DateKey } from "./dates";
import { parseEntryCore, type EntryCore } from "./entry-fields";
import { MAX_SETTLE_DAYS, parseSettleDate, prepayDateOf, settleDateOf } from "./holding-fields";
import { HOLIDAY_RULES, INTERVAL_MONTHS, type HolidayRule, type IntervalMonths, type RecurringMode } from "./kinds";
import { monthToDate, type MonthKey } from "./month";
import { recurringModeOf } from "./recurring";
import { NOT_FOUND, PERIOD_INVALID, checked, labelled, oneOf, parseAmount, parseDay, parseEntryDate, parseName, parseNote, parsePeriod, parseShares, requiredId, type Fields } from "./validation";

// 固定收支的表單 與確認或略過待處理的一期

/**
 * startMonth 存那個月的 1 號 每月一次是 null
 * 定期定額的轉入帳戶由 service 照那一檔填
 */
export type RecurringInput = EntryCore & {
  dayOfMonth: number;
  name: string | null;
  intervalMonths: IntervalMonths;
  startMonth: string | null;
  holidayRule: HolidayRule;
  mode: RecurringMode;
  holdingId: number | null;
  allocate: boolean;
  subscription: boolean;
};

export type RecurringFieldName =
  | "kind"
  | "accountId"
  | "counterAccountId"
  | "categoryId"
  | "amount"
  | "dayOfMonth"
  | "note"
  | "name"
  | "intervalMonths"
  | "startMonth"
  | "holidayRule"
  | "holdingId"
  | "allocate"
  | "subscription";

function parseInterval(raw: string): Parsed<IntervalMonths> {
  const text = raw.trim();
  if (text === "") return ok(1);
  const interval = INTERVAL_MONTHS.find((value) => String(value) === text);
  return interval === undefined ? fail("多久一次不正確") : ok(interval);
}

/**
 * regular 或帶 holdingId 的 transfer 是定期定額 一定要選一檔
 * 空白的間隔與假日規則是每月 照原日
 */
export function parseRecurringFields(fields: Fields<RecurringFieldName>): Parsed<RecurringInput> {
  const regular = fields.kind === "regular" || (fields.kind === "transfer" && fields.holdingId.trim() !== "");
  const holdingId = regular ? requiredId(fields.holdingId, "請選擇要買哪一檔", NOT_FOUND.holding) : ok(null);
  if (!holdingId.ok) return holdingId;
  // 定期定額的轉入帳戶跟著那一檔走 不看表單送來的
  const core = parseEntryCore(regular ? { ...fields, kind: "transfer" } : fields, { counterFromHolding: regular });
  if (!core.ok) return core;
  const dayOfMonth = parseDay(fields.dayOfMonth, "每月的日期要在 1 到 31 日之間");
  if (!dayOfMonth.ok) return dayOfMonth;
  const name = fields.name.trim() === "" ? ok(null) : parseName(fields.name);
  if (!name.ok) return name;
  const intervalMonths = parseInterval(fields.intervalMonths);
  if (!intervalMonths.ok) return intervalMonths;
  const startMonth = intervalMonths.value === 1 || fields.startMonth.trim() === "" ? null : parsePeriod(fields.startMonth);
  if (startMonth === null && intervalMonths.value !== 1 && fields.startMonth.trim() !== "") return fail("從哪個月開始不正確");
  // 台股休市不成交 券商一律順延到下一個營業日 不給選
  const holidayRule = regular ? "after" : fields.holidayRule.trim() === "" ? "none" : oneOf(HOLIDAY_RULES, fields.holidayRule);
  if (!holidayRule) return fail("遇假日的處理方式不正確");
  const allocate = core.value.kind === "income" && checked(fields.allocate);
  return ok({
    ...core.value,
    dayOfMonth: dayOfMonth.value,
    name: name.value,
    intervalMonths: intervalMonths.value,
    startMonth: startMonth === null ? null : monthToDate(startMonth),
    holidayRule,
    mode: recurringModeOf({ regular, allocate }),
    holdingId: holdingId.value,
    allocate,
    subscription: core.value.kind === "expense" && checked(fields.subscription),
  });
}

/** 定期定額先扣 amount 成交 cost 多扣的那一筆在 refund 的日子退回 settleDate 是扣款日 */
export type ConfirmBuy = { shares: number; cost: number; settleDate: DateKey; refund: { amount: number; date: DateKey } | null };

/** 確認待處理的一期 金額可以跟預計的不同 buy 只有定期定額有 amount 是扣款 */
type ConfirmInput = { ruleId: number; period: MonthKey; amount: number; date: DateKey; note: string | null; buy: ConfirmBuy | null };

export type ConfirmFieldName = "ruleId" | "period" | "amount" | "cost" | "date" | "settleDate" | "refundDate" | "note" | "shares";

export function parseConfirmFields(fields: Fields<ConfirmFieldName>, today: DateKey): Parsed<ConfirmInput> {
  const occurrence = parseOccurrenceFields(fields);
  if (!occurrence.ok) return occurrence;
  const amount = parseAmount(fields.amount);
  if (!amount.ok) return amount;
  const date = parseEntryDate(fields.date, today);
  if (!date.ok) return date;
  const note = parseNote(fields.note);
  if (!note.ok) return note;
  const base = { ...occurrence.value, amount: amount.value, date: date.value, note: note.value };
  if (fields.shares.trim() === "") return ok({ ...base, buy: null });
  const buy = parseConfirmBuy(fields, amount.value, date.value);
  return buy.ok ? ok({ ...base, buy: buy.value }) : buy;
}

/** 成交金額沒填當成跟扣款一樣 舊的視窗只送扣款 */
function parseConfirmBuy(fields: Fields<"shares" | "cost" | "settleDate" | "refundDate">, amount: number, trade: DateKey): Parsed<ConfirmBuy> {
  const shares = labelled("股數", parseShares(fields.shares));
  if (!shares.ok) return shares;
  const cost = fields.cost.trim() === "" ? ok(amount) : labelled("成交金額", parseAmount(fields.cost));
  if (!cost.ok) return cost;
  if (cost.value > amount) return fail("成交金額不能比扣款多：券商只用先扣的錢買");
  const settleDate = parseSettleDate(fields.settleDate, trade, { side: "buy", fallback: prepayDateOf });
  if (!settleDate.ok) return settleDate;
  const refund = amount - cost.value;
  if (refund === 0) return ok({ shares: shares.value, cost: cost.value, settleDate: settleDate.value, refund: null });
  const refundDate = parseRefundDate(fields.refundDate, trade);
  if (!refundDate.ok) return refundDate;
  return ok({ shares: shares.value, cost: cost.value, settleDate: settleDate.value, refund: { amount: refund, date: refundDate.value } });
}

/** 多扣的交割日退回 沒填照 T+2 */
export function parseRefundDate(raw: string, trade: DateKey): Parsed<DateKey> {
  if (raw.trim() === "") return ok(settleDateOf(trade));
  const date = parseDate(raw.trim());
  if (date === null) return fail("退款日不正確");
  if (date < trade) return fail("退款日不能早於成交日");
  if (date > addDays(trade, MAX_SETTLE_DAYS)) return fail(`退款日最晚是成交後 ${MAX_SETTLE_DAYS} 天`);
  return ok(date);
}

type OccurrenceInput = { ruleId: number; period: MonthKey };

export function parseOccurrenceFields(fields: Fields<"ruleId" | "period">): Parsed<OccurrenceInput> {
  const ruleId = parseSerialId(fields.ruleId);
  if (ruleId === null) return fail(NOT_FOUND.recurring);
  const period = parsePeriod(fields.period);
  if (period === null) return fail(PERIOD_INVALID);
  return ok({ ruleId, period });
}
