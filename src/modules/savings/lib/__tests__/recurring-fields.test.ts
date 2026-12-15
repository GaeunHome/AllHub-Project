import { describe, expect, it } from "vitest";
import { parseConfirmFields, parseOccurrenceFields, parseRecurringFields } from "../recurring-fields";
import { NOT_FOUND, parsePeriod } from "../validation";

const TODAY = "2026-10-14";

describe("parseRecurringFields（固定收支）", () => {
  const rule = (fields: Partial<Record<string, string>> = {}) => ({
    kind: "expense",
    accountId: "1",
    counterAccountId: "",
    categoryId: "",
    amount: "120",
    dayOfMonth: "6",
    note: "",
    name: "",
    intervalMonths: "",
    startMonth: "",
    holidayRule: "",
    holdingId: "",
    allocate: "",
    subscription: "",
    ...fields,
  });

  it("支出才算訂閱：沒打勾是一般的固定收支，收入與轉帳直接 POST 也不會變成訂閱", () => {
    expect(parseRecurringFields(rule({ subscription: "on" }))).toMatchObject({ ok: true, value: { subscription: true } });
    expect(parseRecurringFields(rule())).toMatchObject({ ok: true, value: { subscription: false } });
    expect(parseRecurringFields(rule({ kind: "income", subscription: "on" }))).toMatchObject({ ok: true, value: { subscription: false } });
    expect(parseRecurringFields(rule({ kind: "transfer", counterAccountId: "2", subscription: "on" }))).toMatchObject({ ok: true, value: { subscription: false } });
  });

  it("每月 6 日的支出_沒填的間隔、假日規則是每月、照原日；一般的固定收支一律到期自動記帳（站長的決定，表單沒有記帳方式）", () => {
    expect(parseRecurringFields(rule({ categoryId: "3", note: "Netflix" }))).toEqual({
      ok: true,
      value: {
        kind: "expense",
        accountId: 1,
        counterAccountId: null,
        categoryId: 3,
        amount: 120,
        dayOfMonth: 6,
        note: "Netflix",
        name: null,
        intervalMonths: 1,
        startMonth: null,
        holidayRule: "none",
        mode: "auto",
        holdingId: null,
        allocate: false,
        subscription: false,
      },
    });
  });

  it("名稱、每 2 個月從 8 月開始（存 1 號）、遇假日延後、自動記帳", () => {
    expect(parseRecurringFields(rule({ name: " 電費 ", intervalMonths: "2", startMonth: "2026-08", holidayRule: "after" }))).toMatchObject({
      ok: true,
      value: { name: "電費", intervalMonths: 2, startMonth: "2026-08-01", holidayRule: "after", mode: "auto" },
    });
  });

  it("每月一次時不看起始月份", () => {
    expect(parseRecurringFields(rule({ intervalMonths: "1", startMonth: "2026-12" }))).toMatchObject({ ok: true, value: { startMonth: null } });
  });

  it.each([
    [{ intervalMonths: "4" }, "多久一次"],
    [{ intervalMonths: "2", startMonth: "2026-13" }, "哪個月開始"],
    [{ holidayRule: "skip" }, "遇假日"],
    [{ name: "字".repeat(21) }, "20 個字"],
  ])("%j_錯誤提到「%s」", (fields, keyword) => {
    expect(parseRecurringFields(rule(fields))).toEqual({ ok: false, error: expect.stringContaining(keyword) });
  });

  it("定期定額（regular 或帶 holdingId 的轉帳）_要選哪一檔，轉入帳戶先是 null（service 照那一檔填），分類忽略", () => {
    const expected = { ok: true, value: { kind: "transfer", accountId: 1, counterAccountId: null, categoryId: null, holdingId: 21, mode: "confirm" } };

    expect(parseRecurringFields(rule({ kind: "regular", holdingId: "21", counterAccountId: "9", categoryId: "3" }))).toMatchObject(expected);
    expect(parseRecurringFields(rule({ kind: "transfer", holdingId: "21", counterAccountId: "9" }))).toMatchObject(expected);
    expect(parseRecurringFields(rule({ kind: "regular", holdingId: "" }))).toEqual({ ok: false, error: expect.stringContaining("哪一檔") });
    expect(parseRecurringFields(rule({ kind: "regular", holdingId: "abc" }))).toEqual({ ok: false, error: NOT_FOUND.holding });
  });

  it("定期定額遇假日一律順延到下一個營業日（台股休市不成交）：表單送來照原日、提前也存成順延", () => {
    for (const holidayRule of ["", "none", "before", "after"]) {
      expect(parseRecurringFields(rule({ kind: "regular", holdingId: "21", holidayRule }))).toMatchObject({ ok: true, value: { holidayRule: "after" } });
    }
    expect(parseRecurringFields(rule({ kind: "transfer", counterAccountId: "2", holidayRule: "before" }))).toMatchObject({ ok: true, value: { holidayRule: "before" } });
  });

  it("定期定額要確認股數、薪水要確認實際金額_一律到期請我確認；其他的（收入、轉帳、訂閱）一律自動記帳", () => {
    expect(parseRecurringFields(rule({ kind: "regular", holdingId: "21" }))).toMatchObject({ ok: true, value: { mode: "confirm" } });
    expect(parseRecurringFields(rule({ kind: "income", allocate: "on" }))).toMatchObject({ ok: true, value: { allocate: true, mode: "confirm" } });
    expect(parseRecurringFields(rule({ kind: "income" }))).toMatchObject({ ok: true, value: { allocate: false, mode: "auto" } });
    expect(parseRecurringFields(rule({ kind: "transfer", counterAccountId: "2" }))).toMatchObject({ ok: true, value: { mode: "auto" } });
    expect(parseRecurringFields(rule({ subscription: "on" }))).toMatchObject({ ok: true, value: { subscription: true, mode: "auto" } });
  });

  it("舊的表單或直接 POST 帶記帳方式_不理它：一般的照樣自動記，薪水與定期定額照樣要確認", () => {
    expect(parseRecurringFields(rule({ mode: "confirm" }))).toMatchObject({ ok: true, value: { mode: "auto" } });
    expect(parseRecurringFields(rule({ kind: "income", allocate: "on", mode: "auto" }))).toMatchObject({ ok: true, value: { mode: "confirm" } });
    expect(parseRecurringFields(rule({ kind: "regular", holdingId: "21", mode: "auto" }))).toMatchObject({ ok: true, value: { mode: "confirm" } });
  });

  it("「這是薪水」只有收入有效", () => {
    expect(parseRecurringFields(rule({ kind: "income", allocate: "on" }))).toMatchObject({ ok: true, value: { allocate: true } });
    expect(parseRecurringFields(rule({ kind: "expense", allocate: "on" }))).toMatchObject({ ok: true, value: { allocate: false, mode: "auto" } });
  });

  it("每月轉帳（定期定額）", () => {
    expect(parseRecurringFields(rule({ kind: "transfer", counterAccountId: "2" }))).toMatchObject({ ok: true, value: { kind: "transfer", counterAccountId: 2, categoryId: null } });
  });

  it.each(["0", "32", "", "6.5"])("日期 %j_要在 1 到 31 日之間", (dayOfMonth) => {
    expect(parseRecurringFields(rule({ dayOfMonth }))).toEqual({ ok: false, error: expect.stringContaining("1 到 31 日") });
  });

  it("轉入與轉出同一個帳戶_錯誤", () => {
    expect(parseRecurringFields(rule({ kind: "transfer", counterAccountId: "1" }))).toEqual({ ok: false, error: expect.stringContaining("同一個帳戶") });
  });
});

describe("parseConfirmFields 與 parseOccurrenceFields（確認或略過待處理的一期）", () => {
  const confirm = (fields: Partial<Record<"ruleId" | "period" | "amount" | "cost" | "date" | "settleDate" | "refundDate" | "note" | "shares", string>> = {}) => ({
    ruleId: "30",
    period: "2026-10",
    amount: "4,916",
    cost: "",
    date: TODAY,
    settleDate: "",
    refundDate: "",
    note: "",
    shares: "",
    ...fields,
  });

  it("金額可以跟預計的不同；股數選填（只有定期定額要）；沒有股數時沒有扣款日與退款", () => {
    expect(parseConfirmFields(confirm(), TODAY)).toEqual({ ok: true, value: { ruleId: 30, period: "2026-10", amount: 4916, date: TODAY, note: null, buy: null } });
    expect(parseConfirmFields(confirm({ shares: "19" }), TODAY)).toMatchObject({ ok: true, value: { buy: { shares: 19 } } });
  });

  it("定期定額（有股數）：扣款日沒填是成交日的前一個營業日（10/14 週三_10/13）；可以照券商改", () => {
    expect(parseConfirmFields(confirm({ shares: "19" }), TODAY)).toMatchObject({ ok: true, value: { buy: { settleDate: "2026-10-13" } } });
    expect(parseConfirmFields(confirm({ shares: "19", settleDate: "2026-10-16" }), TODAY)).toMatchObject({ ok: true, value: { buy: { settleDate: "2026-10-16" } } });
  });

  it("定期定額先扣 5,000、成交 4,916_多扣的 84 退回，退款日沒填是成交後隔一個營業日（10/15 週四，站長的券商）", () => {
    expect(parseConfirmFields(confirm({ shares: "19", amount: "5,000", cost: "4,916" }), TODAY)).toEqual({
      ok: true,
      value: { ruleId: 30, period: "2026-10", amount: 5000, date: TODAY, note: null, buy: { shares: 19, cost: 4916, settleDate: "2026-10-13", refund: { amount: 84, date: "2026-10-15" } } },
    });
    expect(parseConfirmFields(confirm({ shares: "19", amount: "5,000", cost: "4,916", refundDate: "2026-10-19" }), TODAY)).toMatchObject({ ok: true, value: { buy: { refund: { amount: 84, date: "2026-10-19" } } } });
  });

  it("成交金額沒填或跟扣款一樣_沒有退款（舊的視窗只送扣款）", () => {
    expect(parseConfirmFields(confirm({ shares: "19", amount: "5,000" }), TODAY)).toMatchObject({ ok: true, value: { buy: { cost: 5000, refund: null } } });
    expect(parseConfirmFields(confirm({ shares: "19", amount: "5,000", cost: "5,000" }), TODAY)).toMatchObject({ ok: true, value: { buy: { cost: 5000, refund: null } } });
  });

  it.each([
    [{ ruleId: "0" }, NOT_FOUND.recurring],
    [{ period: "2026-13" }, "這一期"],
    [{ amount: "" }, "金額"],
    [{ date: "2026-10-20" }, "未來"],
    [{ shares: "0" }, "股數"],
    [{ shares: "19", settleDate: "2026-09-29" }, "扣款日最早是成交前 14 天"],
    [{ shares: "19", cost: "0" }, "成交金額"],
    [{ shares: "19", cost: "4,917" }, "成交金額不能比扣款多"],
    [{ shares: "19", amount: "5,000", cost: "4,916", refundDate: "2026-10-13" }, "退款日不能早於成交日"],
    [{ shares: "19", amount: "5,000", cost: "4,916", refundDate: "2026-10-29" }, "退款日最晚是成交後 14 天"],
  ])("%j_錯誤提到「%s」", (fields, keyword) => {
    expect(parseConfirmFields(confirm(fields), TODAY)).toEqual({ ok: false, error: expect.stringContaining(keyword) });
  });

  it("期別收 YYYY-MM，資料庫格式的 1 號也收", () => {
    expect(parseOccurrenceFields({ ruleId: "30", period: "2026-10-01" })).toEqual({ ok: true, value: { ruleId: 30, period: "2026-10" } });
    expect(parsePeriod("2026-10-15")).toBeNull();
  });
});
