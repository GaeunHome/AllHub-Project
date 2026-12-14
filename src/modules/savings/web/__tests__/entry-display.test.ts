import { describe, expect, it } from "vitest";
import { entryTitle, recordCells, recordTitle, signedAmount } from "../entry-display";

const names = { accountName: "國泰", counterAccountName: null, categoryName: null, note: null };

describe("entryTitle：紀錄與固定收支那一列的名稱", () => {
  it("收入與支出_用分類的名稱，沒有分類也沒有備註是「未分類」", () => {
    expect(entryTitle({ ...names, kind: "expense", categoryName: "餐飲", note: "午餐" })).toBe("餐飲");
    expect(entryTitle({ ...names, kind: "income", categoryName: null })).toBe("未分類");
  });

  it("沒有分類但有備註_備註當名稱（比一排「未分類」認得出是哪一筆）", () => {
    expect(entryTitle({ ...names, kind: "expense", note: "高鐵票" })).toBe("高鐵票");
  });

  it("轉帳_寫出從哪裡轉到哪裡（另一邊刪掉了也寫得出來）", () => {
    expect(entryTitle({ ...names, kind: "transfer", counterAccountName: "郵局", note: "發薪分配" })).toBe("國泰 → 郵局");
    expect(entryTitle({ ...names, kind: "transfer" })).toBe("國泰 → 已刪除的帳戶");
  });

  it("調整_叫「調整」；信用卡的調整是未繳的增減，叫「調整未繳」", () => {
    expect(entryTitle({ ...names, kind: "adjust" })).toBe("調整");
    expect(entryTitle({ ...names, kind: "adjust" }, "credit")).toBe("調整未繳");
  });
});

describe("recordCells：紀錄頁表格的分類、名稱與備註、帳戶三欄（站長選的帳本表格）", () => {
  const plain = { ...names, shares: null, holdingSymbol: null, recurring: false, recurringName: null };

  it("收支：分類欄是分類的名稱，名稱是備註，帳戶欄是那個帳戶", () => {
    expect(recordCells({ ...plain, kind: "expense", categoryName: "餐飲", note: "午餐" })).toEqual({ category: "餐飲", name: "午餐", note: null, account: "國泰" });
  });

  it("沒有備註：名稱照寫分類的名稱（名稱那一格不空著，樣稿的薪水、提領現金也是這樣）", () => {
    expect(recordCells({ ...plain, kind: "expense", categoryName: "餐飲" })).toEqual({ category: "餐飲", name: "餐飲", note: null, account: "國泰" });
  });

  it("沒有分類：分類欄寫「未分類」，名稱是備註；兩個都沒有時名稱也是未分類", () => {
    expect(recordCells({ ...plain, kind: "expense", note: "高鐵票" })).toEqual({ category: "未分類", name: "高鐵票", note: null, account: "國泰" });
    expect(recordCells({ ...plain, kind: "income" })).toEqual({ category: "未分類", name: "未分類", note: null, account: "國泰" });
  });

  it("轉帳：分類欄寫轉帳，帳戶欄寫從哪裡轉到哪裡（另一邊刪掉了也寫得出來），名稱是備註，沒有備註時寫轉帳", () => {
    expect(recordCells({ ...plain, kind: "transfer", counterAccountName: "郵局", note: "發薪分配" })).toEqual({ category: "轉帳", name: "發薪分配", note: null, account: "國泰 → 郵局" });
    expect(recordCells({ ...plain, kind: "transfer" })).toEqual({ category: "轉帳", name: "轉帳", note: null, account: "國泰 → 已刪除的帳戶" });
  });

  it("調整：分類欄寫「調整」；信用卡的調整是未繳的增減，寫「調整未繳」；帳單補的寫出它的備註", () => {
    expect(recordCells({ ...plain, kind: "adjust" })).toEqual({ category: "調整", name: "調整", note: null, account: "國泰" });
    expect(recordCells({ ...plain, kind: "adjust", accountName: "國泰信用卡", note: "帳單差額" }, "credit")).toEqual({ category: "調整未繳", name: "帳單差額", note: null, account: "國泰信用卡" });
  });
});

describe("買賣持股的紀錄", () => {
  const trade = { ...names, kind: "transfer" as const, accountName: "台銀", counterAccountName: "臺銀證券", recurring: false, recurringName: null };

  it("名稱寫買進或賣出、代號與股數，例如「買進 006208 12 股」；股數上千加千分位", () => {
    expect(recordTitle({ ...trade, shares: 12, holdingSymbol: "006208" })).toBe("買進 006208 12 股");
    expect(recordTitle({ ...trade, shares: -5, holdingSymbol: "0050" })).toBe("賣出 0050 5 股");
    expect(recordTitle({ ...trade, shares: 1500, holdingSymbol: "006208" })).toBe("買進 006208 1,500 股");
  });

  it("持股已經刪掉（沒有代號）_照樣寫得出買進幾股", () => {
    expect(recordTitle({ ...trade, shares: 12, holdingSymbol: null })).toBe("買進 12 股");
  });

  it("表格：分類欄寫買進或賣出，名稱寫代號與股數，帳戶欄寫從哪個帳戶到哪個帳戶；沒改過的預設備註跟名稱重複，不再寫一次，自己寫的備註寫在名稱後面", () => {
    expect(recordCells({ ...trade, shares: 12, holdingSymbol: "006208", note: "買進 006208 12 股" })).toEqual({ category: "買進", name: "買進 006208 12 股", note: null, account: "台銀 → 臺銀證券" });
    expect(recordCells({ ...trade, shares: 12, holdingSymbol: "006208", note: "加碼" })).toEqual({ category: "買進", name: "買進 006208 12 股", note: "加碼", account: "台銀 → 臺銀證券" });
    expect(recordCells({ ...trade, shares: -5, holdingSymbol: "0050", note: null }).category).toBe("賣出");
  });

  it("一般的轉帳（沒有股數）_照轉帳的寫法", () => {
    const transfer = { ...trade, shares: null, holdingSymbol: null, note: "存錢" };

    expect(recordTitle(transfer)).toBe("台銀 → 臺銀證券");
    expect(recordCells(transfer)).toEqual({ category: "轉帳", name: "存錢", note: null, account: "台銀 → 臺銀證券" });
  });
});

describe("固定收支記的紀錄：寫規則的名稱（一般文字）", () => {
  const record = { ...names, kind: "expense" as const, categoryName: "訂閱", shares: null, holdingSymbol: null, recurring: true };

  it("有名稱_沒有備註時名稱寫規則的名稱（後面寫固定收支）；有備註時名稱是備註，規則的名稱寫在後面", () => {
    expect(recordCells({ ...record, recurringName: "電費" })).toEqual({ category: "訂閱", name: "電費", note: "固定收支", account: "國泰" });
    expect(recordCells({ ...record, note: "十月", recurringName: "電費" })).toEqual({ category: "訂閱", name: "十月", note: "電費", account: "國泰" });
  });

  it("規則沒有名稱（舊資料）_名稱照分類，後面寫「固定收支」", () => {
    expect(recordCells({ ...record, recurringName: null })).toEqual({ category: "訂閱", name: "訂閱", note: "固定收支", account: "國泰" });
  });

  it("名稱就是這筆的備註（沒有備註的規則用名稱當備註）_不重複，改寫「固定收支」", () => {
    expect(recordCells({ ...record, note: "Netflix", recurringName: "Netflix" })).toEqual({ category: "訂閱", name: "Netflix", note: "固定收支", account: "國泰" });
  });

  it("名稱跟分類一樣（例如分類與規則都叫薪水）_不重複，改寫「固定收支」", () => {
    expect(recordCells({ ...record, kind: "income", categoryName: "薪水", recurringName: "薪水" })).toEqual({ category: "薪水", name: "薪水", note: "固定收支", account: "國泰" });
  });

  it("定期定額買進_名稱是買進幾股，後面是規則的名稱（自己寫的備註在前、規則的名稱在括號裡），帳戶欄是從哪裡到哪裡", () => {
    const regularBuy = { ...record, kind: "transfer" as const, accountName: "台銀", counterAccountName: "臺銀證券", categoryName: null, shares: 3, holdingSymbol: "006208", note: null, recurringName: "006208 定期定額" };

    expect(recordCells(regularBuy)).toEqual({ category: "買進", name: "買進 006208 3 股", note: "006208 定期定額", account: "台銀 → 臺銀證券" });
    expect(recordCells({ ...regularBuy, note: "加碼" }).note).toBe("加碼（006208 定期定額）");
  });
});

describe("signedAmount：紀錄頁的金額", () => {
  it("收入帶 +、支出帶 -", () => {
    expect(signedAmount("income", 43000)).toBe("+$43,000");
    expect(signedAmount("expense", 120)).toBe("-$120");
  });

  it("轉帳不帶符號、調整照差額的正負號", () => {
    expect(signedAmount("transfer", 2500)).toBe("$2,500");
    expect(signedAmount("adjust", -350)).toBe("-$350");
    expect(signedAmount("adjust", 1200)).toBe("+$1,200");
  });

  it("信用卡的調整寫未繳的增減：餘額 +480 是未繳少了 480（-$480），不會讀成欠更多", () => {
    expect(signedAmount("adjust", 480, "credit")).toBe("-$480");
    expect(signedAmount("adjust", -500, "credit")).toBe("+$500");
    expect(signedAmount("expense", 120, "credit")).toBe("-$120");
  });
});

describe("定期定額多扣的退款", () => {
  const refund = { ...names, kind: "transfer" as const, accountName: "臺銀證券", counterAccountName: "台銀", shares: null, holdingSymbol: "006208", refundOfId: 80, recurring: false, recurringName: null };

  it("名稱寫「定期定額退款 006208」，分類欄寫退款，帳戶欄寫從證券帳戶退回哪個帳戶；自己寫的備註接在名稱後面", () => {
    expect(recordTitle(refund)).toBe("定期定額退款 006208");
    expect(recordCells(refund)).toEqual({ category: "退款", name: "定期定額退款 006208", note: null, account: "臺銀證券 → 台銀" });
    expect(recordCells({ ...refund, note: "晚一天退" })).toMatchObject({ name: "定期定額退款 006208", note: "晚一天退" });
  });

  it("持股已經刪掉（沒有代號）_寫「定期定額退款」", () => {
    expect(recordTitle({ ...refund, holdingSymbol: null })).toBe("定期定額退款");
  });
});
