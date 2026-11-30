import { describe, expect, it } from "vitest";
import { effectiveMode, initialRecurringState, recurringFormReducer, recurringTypeOf, startMonthOptions, type RecurringFormState } from "../recurring-choice";

const state = (fields: Partial<RecurringFormState>): RecurringFormState => ({
  type: "expense",
  intervalMonths: 1,
  startMonth: "2026-10",
  day: 10,
  holidayRule: "none",
  allocate: false,
  suggest: true,
  ...fields,
});

describe("換類型時建議的假日規則（只在新增時）", () => {
  it("換成定期定額_遇假日改成延後（臺銀證券的扣款日遇假日順延到下一個交易日）", () => {
    expect(recurringFormReducer(state({}), { type: "type", value: "regular" }).holidayRule).toBe("after");
  });

  it("自己選過提前_不被換掉", () => {
    expect(recurringFormReducer(state({ holidayRule: "before" }), { type: "type", value: "regular" }).holidayRule).toBe("before");
  });

  it("修改舊規則_不動原本的設定", () => {
    expect(recurringFormReducer(state({ suggest: false }), { type: "type", value: "regular" }).holidayRule).toBe("none");
  });
});

describe("記帳方式（表單不再讓人選，站長的決定）", () => {
  it("定期定額要確認股數、薪水要確認實際金額，到期請我確認", () => {
    expect(effectiveMode(state({ type: "regular" }))).toBe("confirm");
    expect(effectiveMode(state({ type: "income", allocate: true }))).toBe("confirm");
  });

  it("其他的支出、收入、轉帳與訂閱，到期自動記帳；新增訂閱與其他固定收支也是", () => {
    expect(effectiveMode(state({ type: "expense" }))).toBe("auto");
    expect(effectiveMode(state({ type: "income" }))).toBe("auto");
    expect(effectiveMode(state({ type: "transfer" }))).toBe("auto");
    expect(effectiveMode(initialRecurringState(undefined, "subscription", "2026-10-14"))).toBe("auto");
    expect(effectiveMode(initialRecurringState(undefined, "other", "2026-10-14"))).toBe("auto");
    expect(effectiveMode(initialRecurringState(undefined, "salary", "2026-10-14"))).toBe("confirm");
    expect(effectiveMode(initialRecurringState(undefined, "regular-buy", "2026-10-14"))).toBe("confirm");
  });

  it("薪水只有收入才有：換成別的類型時勾選取消，變成到期自動記帳", () => {
    const next = recurringFormReducer(state({ type: "income", allocate: true }), { type: "type", value: "expense" });

    expect(next.allocate).toBe(false);
    expect(effectiveMode(next)).toBe("auto");
  });
});

describe("recurringTypeOf：修改時的類型", () => {
  it("有持股的轉帳是定期定額，其他照紀錄的類型", () => {
    expect(recurringTypeOf({ kind: "transfer", holdingId: 51 })).toBe("regular");
    expect(recurringTypeOf({ kind: "transfer", holdingId: null })).toBe("transfer");
    expect(recurringTypeOf({ kind: "income", holdingId: null })).toBe("income");
  });
});

describe("startMonthOptions：從哪個月開始", () => {
  it("從這個月起 12 個月，間隔最長一年，每一種排法都選得到", () => {
    const months = startMonthOptions("2026-10-14");

    expect(months).toHaveLength(12);
    expect([months[0], months.at(-1)]).toEqual(["2026-10", "2027-09"]);
  });

  it("修改時原本的月份在範圍外_也列出來，照時間排", () => {
    expect(startMonthOptions("2026-10-14", "2026-08").slice(0, 2)).toEqual(["2026-08", "2026-10"]);
    expect(startMonthOptions("2026-10-14", "2026-11")).toHaveLength(12);
  });
});
