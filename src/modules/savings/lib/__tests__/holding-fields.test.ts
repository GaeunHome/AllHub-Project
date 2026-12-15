import { describe, expect, it } from "vitest";
import { parseHoldingFields, parseHoldingUpdateFields, parseRefundDate, parseSettleDate, parseSplitFields, parseTradeFields, prepayDateOf, refundDateOf, settleDateOf } from "../holding-fields";
import { NOT_FOUND } from "../validation";

const TODAY = "2026-10-14";

describe("parseHoldingFields 與 parseHoldingUpdateFields（持股：照券商 App 的庫存頁）", () => {
  const holding = (fields: Partial<Record<"accountId" | "symbol" | "shares" | "cost", string>> = {}) => ({ accountId: "7", symbol: " 006208 ", shares: "120", cost: "27,600", ...fields });

  it("代號正規化、股數與總成本", () => {
    expect(parseHoldingFields(holding({ symbol: "00679b" }))).toEqual({ ok: true, value: { accountId: 7, symbol: "00679B", shares: 120, cost: 27_600 } });
  });

  it("股數與成本都可以是 0", () => {
    expect(parseHoldingFields(holding({ shares: "0", cost: "0" }))).toMatchObject({ ok: true, value: { shares: 0, cost: 0 } });
  });

  it.each([
    [{ accountId: "" }, "投資帳戶"],
    [{ accountId: "x" }, NOT_FOUND.account],
    [{ symbol: " " }, "代號"],
    [{ symbol: "2330.TW" }, "找不到這個代號"],
    [{ shares: "1.5" }, "目前股數"],
    [{ cost: "-1" }, "總成本"],
  ])("%j_錯誤提到「%s」", (fields, keyword) => {
    expect(parseHoldingFields(holding(fields))).toEqual({ ok: false, error: expect.stringContaining(keyword) });
  });

  it("修改只收股數與總成本", () => {
    expect(parseHoldingUpdateFields({ shares: "132", cost: "30,700" })).toEqual({ ok: true, value: { shares: 132, cost: 30_700 } });
  });
});

describe("parseTradeFields（買進與賣出）", () => {
  const trade = (fields: Partial<Record<"holdingId" | "accountId" | "shares" | "amount" | "date" | "settleDate" | "note", string>> = {}) => ({
    holdingId: "21",
    accountId: "1",
    shares: "12",
    amount: "3,105",
    date: TODAY,
    settleDate: "",
    note: "",
    ...fields,
  });

  it("持股、存款帳戶、股數、實際扣款或入帳（含手續費）、日期、備註；交割日沒填是成交後第 2 個營業日（10/14 週三成交_10/16 週五）", () => {
    expect(parseTradeFields(trade(), "buy", TODAY)).toEqual({ ok: true, value: { holdingId: 21, accountId: 1, shares: 12, amount: 3105, date: TODAY, settleDate: "2026-10-16", note: null } });
  });

  it("交割日可以照券商改（颱風停市、定期定額先扣）：可以是未來；不能早於成交日、不能晚於成交後 14 天", () => {
    expect(parseTradeFields(trade({ settleDate: "2026-10-19" }), "sell", TODAY)).toMatchObject({ ok: true, value: { date: TODAY, settleDate: "2026-10-19" } });
    expect(parseTradeFields(trade({ settleDate: TODAY }), "buy", TODAY)).toMatchObject({ ok: true, value: { settleDate: TODAY } });
    expect(parseTradeFields(trade({ settleDate: "2026-10-28" }), "buy", TODAY)).toMatchObject({ ok: true, value: { settleDate: "2026-10-28" } });
    expect(parseTradeFields(trade({ settleDate: "2026-10-13" }), "buy", TODAY)).toEqual({ ok: false, error: "交割日不能早於成交日" });
    expect(parseTradeFields(trade({ settleDate: "2026-10-29" }), "buy", TODAY)).toEqual({ ok: false, error: "交割日最晚是成交後 14 天" });
    expect(parseTradeFields(trade({ settleDate: "2026-02-30" }), "buy", TODAY)).toEqual({ ok: false, error: "交割日不正確" });
  });

  it.each([
    [{ holdingId: "" }, "buy", NOT_FOUND.holding],
    [{ accountId: "" }, "buy", "扣款的帳戶"],
    [{ accountId: "" }, "sell", "入帳的帳戶"],
    [{ shares: "0" }, "buy", "至少 1 股"],
    [{ amount: "0" }, "sell", "至少 1 元"],
    [{ date: "2026-10-15" }, "buy", "未來"],
  ] as const)("%j（%s）_錯誤提到「%s」", (fields, side, keyword) => {
    expect(parseTradeFields(trade(fields), side, TODAY)).toEqual({ ok: false, error: expect.stringContaining(keyword) });
  });
});

describe("settleDateOf（台股 T+2：成交後第 2 個營業日交割，假日照人事總處的辦公日曆表）", () => {
  it.each([
    ["2026-12-10", "2026-12-14", "週四成交_隔週一"],
    ["2026-12-11", "2026-12-15", "週五成交_隔週二"],
    ["2026-12-24", "2026-12-29", "12/25 行憲紀念日放假_隔週二"],
    ["2026-02-11", "2026-02-13", "春節前最後交易日_2/12、2/13 照常交割"],
    ["2026-02-13", "2026-02-24", "春節連假 2/16–2/20 不算_2/24"],
  ])("%s 成交_%s 交割（%s）", (trade, settle) => {
    expect(settleDateOf(trade)).toBe(settle);
  });
});

describe("parseSettleDate 的定期定額（券商先扣款）", () => {
  it("扣款日可以早於成交日，最早成交前 14 天；沒填是成交日的前一個營業日（10/14 週三_10/13）", () => {
    expect(parseSettleDate("2026-10-13", TODAY, { prepay: true })).toEqual({ ok: true, value: "2026-10-13" });
    expect(parseSettleDate("2026-09-30", TODAY, { prepay: true })).toEqual({ ok: true, value: "2026-09-30" });
    expect(parseSettleDate("2026-09-29", TODAY, { prepay: true })).toEqual({ ok: false, error: "扣款日最早是成交前 14 天" });
    expect(parseSettleDate("", TODAY, { prepay: true })).toEqual({ ok: true, value: "2026-10-13" });
  });

  it("自己買進的（不是定期定額）照舊不能早於成交日", () => {
    expect(parseSettleDate("2026-10-13", TODAY)).toEqual({ ok: false, error: "交割日不能早於成交日" });
  });
});

describe("refundDateOf（定期定額多扣的錢在成交後隔一個營業日退回，站長的券商）", () => {
  it.each([
    ["2026-12-14", "2026-12-15", "週一成交_週二退回"],
    ["2026-12-11", "2026-12-14", "週五成交_下週一退回"],
    ["2026-12-24", "2026-12-28", "12/25 行憲紀念日放假_下週一退回"],
    ["2026-10-08", "2026-10-12", "10/9 國慶補假_10/12"],
  ])("%s 成交_%s 退回（%s）", (trade, refund) => {
    expect(refundDateOf(trade)).toBe(refund);
  });

  it("退款日沒填_照它；一般買進的交割日照舊是 T+2", () => {
    expect(parseRefundDate("", "2026-12-14")).toEqual({ ok: true, value: "2026-12-15" });
    expect(settleDateOf("2026-12-14")).toBe("2026-12-16");
  });
});

describe("prepayDateOf（定期定額在成交日的前一個營業日先扣款，站長的券商）", () => {
  it.each([
    ["2026-12-14", "2026-12-11", "約定 12/12 是週六_順延到 12/14 週一成交、12/11 週五扣款"],
    ["2026-10-05", "2026-10-02", "週一成交_上週五"],
    ["2026-12-28", "2026-12-24", "12/25 行憲紀念日放假_12/24 週四"],
    ["2026-02-23", "2026-02-13", "春節連假 2/16–2/20 不算_2/13"],
  ])("%s 成交_%s 扣款（%s）", (trade, prepay) => {
    expect(prepayDateOf(trade)).toBe(prepay);
  });
});

describe("parseSplitFields（股票分割：分割是 1 股變成 N 股，反分割是 N 股併成 1 股）", () => {
  it("分割 1 股變成 4 股、反分割 4 股併成 1 股；前後的空白不算", () => {
    expect(parseSplitFields({ kind: "split", ratio: " 4 " })).toEqual({ ok: true, value: { kind: "split", ratio: 4 } });
    expect(parseSplitFields({ kind: "reverse", ratio: "4" })).toEqual({ ok: true, value: { kind: "reverse", ratio: 4 } });
  });

  it.each(["", "1", "0", "-4", "2.5", "4.0", "四", "1000000", "99999999999999999999"])("比例 %j_擋下，錯誤提到比例（N 要是 2 以上的整數，太大的是打錯）", (ratio) => {
    expect(parseSplitFields({ kind: "split", ratio })).toEqual({ ok: false, error: expect.stringContaining("比例") });
  });

  it.each(["", "merge", "SPLIT"])("種類 %j 不是分割或反分割（表單被改過）_擋下", (kind) => {
    expect(parseSplitFields({ kind, ratio: "4" })).toMatchObject({ ok: false });
  });
});
