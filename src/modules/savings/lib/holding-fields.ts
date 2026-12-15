import { parseSerialId } from "@/core/ids";
import { fail, ok, type Parsed } from "@/core/parsed";
import { addDays, parseDate, type DateKey } from "./dates";
import { addBusinessDays } from "./holidays";
import { formatNumber } from "./money";
import { normalizeSymbol } from "./quotes";
import { NOT_FOUND, labelled, oneOf, parseAmount, parseBalance, parseEntryDate, parseNote, parseShares, requiredId, type Fields } from "./validation";

// 持股與買進賣出的表單

export const SYMBOL_NOT_FOUND = "找不到這個代號：只支援台股上市櫃股票與 ETF";

type HoldingInput = { accountId: number; symbol: string; shares: number; cost: number };

/** 照券商 App 庫存頁的目前股數與總成本 都可以是 0 */
export function parseHoldingFields(fields: Fields<"accountId" | "symbol" | "shares" | "cost">): Parsed<HoldingInput> {
  const accountId = requiredId(fields.accountId, "請選擇投資帳戶", NOT_FOUND.account);
  if (!accountId.ok) return accountId;
  if (fields.symbol.trim() === "") return fail("請輸入股票代號");
  const symbol = normalizeSymbol(fields.symbol);
  if (symbol === null) return fail(SYMBOL_NOT_FOUND);
  const update = parseHoldingUpdateFields(fields);
  if (!update.ok) return update;
  return ok({ accountId: accountId.value, symbol, ...update.value });
}

type HoldingUpdateInput = { shares: number; cost: number };

export function parseHoldingUpdateFields(fields: Fields<"shares" | "cost">): Parsed<HoldingUpdateInput> {
  const shares = labelled("目前股數", parseShares(fields.shares, { allowZero: true }));
  if (!shares.ok) return shares;
  const cost = labelled("總成本", parseBalance(fields.cost));
  if (!cost.ok) return cost;
  return ok({ shares: shares.value, cost: cost.value });
}

/** split 是 1 股變成 ratio 股 reverse 是 ratio 股併成 1 股 */
const SPLIT_KINDS = ["split", "reverse"] as const;
export type SplitKind = (typeof SPLIT_KINDS)[number];
export type SplitInput = { kind: SplitKind; ratio: number };

// 實際的分割比例最多幾十 再大多半是多打了幾個 0
const MAX_SPLIT_RATIO = 1000;
const RATIO_PATTERN = /^\d+$/;

export function parseSplitFields(fields: Fields<"kind" | "ratio">): Parsed<SplitInput> {
  const kind = oneOf(SPLIT_KINDS, fields.kind);
  if (kind === null) return fail("分割的種類不正確");
  const text = fields.ratio.trim();
  if (text === "") return fail("請輸入比例");
  if (!RATIO_PATTERN.test(text)) return fail("比例只能是整數");
  const ratio = Number(text);
  if (ratio < 2) return fail("比例至少是 2");
  if (ratio > MAX_SPLIT_RATIO) return fail(`比例不能超過 ${formatNumber(MAX_SPLIT_RATIO)}`);
  return ok({ kind, ratio });
}

// 台股 T+2 交割 存款到那天上午才扣或入帳 證交所休市的日子跟人事總處的辦公日曆表一樣
const SETTLE_BUSINESS_DAYS = 2;
// 春節連假最長 T+2 也在 14 天內 再晚多半是選錯日期
export const MAX_SETTLE_DAYS = 14;

export function settleDateOf(trade: DateKey): DateKey {
  return addBusinessDays(trade, SETTLE_BUSINESS_DAYS);
}

/** 定期定額在成交日的前一個營業日先扣約定的金額 多的隔一個營業日退回 */
export function prepayDateOf(trade: DateKey): DateKey {
  return addBusinessDays(trade, -1);
}

type SettleRule = { prepay?: boolean };

/**
 * 沒填照 T+2 可以是未來 颱風停市時可以改
 * prepay 是定期定額 券商先扣款 預設成交日的前一個營業日 可以早於成交日
 */
export function parseSettleDate(raw: string, trade: DateKey, { prepay = false }: SettleRule = {}): Parsed<DateKey> {
  if (raw.trim() === "") return ok(prepay ? prepayDateOf(trade) : settleDateOf(trade));
  return dateAround(raw, trade, "交割日", prepay ? addDays(trade, -MAX_SETTLE_DAYS) : trade);
}

/** 定期定額多扣的錢在成交後隔一個營業日退回 站長的券商 跟一般買進的 T+2 交割不同 */
export function refundDateOf(trade: DateKey): DateKey {
  return addBusinessDays(trade, 1);
}

/** 沒填照成交後隔一個營業日 */
export function parseRefundDate(raw: string, trade: DateKey): Parsed<DateKey> {
  if (raw.trim() === "") return ok(refundDateOf(trade));
  return dateAround(raw, trade, "退款日", trade);
}

/** 填的日子要在 earliest 與成交後 MAX_SETTLE_DAYS 天之間 錯誤訊息照欄位的名稱 */
function dateAround(raw: string, trade: DateKey, label: "交割日" | "退款日", earliest: DateKey): Parsed<DateKey> {
  const date = parseDate(raw.trim());
  if (date === null) return fail(`${label}不正確`);
  if (date < earliest) return fail(earliest === trade ? `${label}不能早於成交日` : `扣款日最早是成交前 ${MAX_SETTLE_DAYS} 天`);
  if (date > addDays(trade, MAX_SETTLE_DAYS)) return fail(`${label}最晚是成交後 ${MAX_SETTLE_DAYS} 天`);
  return ok(date);
}

/**
 * 定期定額確認來的買進 券商先扣款 扣款日可以早於成交日
 * 規則刪掉後 recurring 是 false 看存的扣款日早於成交日 畫面與伺服器共用
 */
export function isPrepaidBuy(trade: { shares: number | null; recurring: boolean; settleDate: DateKey | null; date: DateKey }): boolean {
  return (trade.shares ?? 0) > 0 && (trade.recurring || (trade.settleDate !== null && trade.settleDate < trade.date));
}

/** accountId 買進是扣款的帳戶 賣出是入帳的帳戶 amount 是實際扣款或入帳 含手續費 */
export type TradeInput = { holdingId: number; accountId: number; shares: number; amount: number; date: DateKey; settleDate: DateKey; note: string | null };

export function parseTradeFields(fields: Fields<"holdingId" | "accountId" | "shares" | "amount" | "date" | "settleDate" | "note">, side: "buy" | "sell", today: DateKey): Parsed<TradeInput> {
  const holdingId = parseSerialId(fields.holdingId);
  if (holdingId === null) return fail(NOT_FOUND.holding);
  const accountId = requiredId(fields.accountId, side === "buy" ? "請選擇扣款的帳戶" : "請選擇入帳的帳戶", NOT_FOUND.account);
  if (!accountId.ok) return accountId;
  const shares = parseShares(fields.shares);
  if (!shares.ok) return shares;
  const amount = parseAmount(fields.amount);
  if (!amount.ok) return amount;
  const date = parseEntryDate(fields.date, today);
  if (!date.ok) return date;
  const settleDate = parseSettleDate(fields.settleDate, date.value);
  if (!settleDate.ok) return settleDate;
  const note = parseNote(fields.note);
  if (!note.ok) return note;
  return ok({ holdingId, accountId: accountId.value, shares: shares.value, amount: amount.value, date: date.value, settleDate: settleDate.value, note: note.value });
}
