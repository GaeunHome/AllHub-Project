import { describe, expect, it } from "vitest";
import { regularBuyReducer, type RegularBuyState } from "../regular-buy-state";

// 確認定期定額的視窗 成交價與扣款是估算的依據 股數與成交金額照券商 App 填過就不再蓋掉

const START: RegularBuyState = { price: "258.70", shares: "11", cost: "2847", amount: "3000", edited: false };

describe("regularBuyReducer（定期定額的成交價、股數、成交金額與扣款）", () => {
  it("改成交價_照新的價格重估股數與成交金額（扣款 3,000、256.35 元_11 股 2,821，手續費 1 元）", () => {
    expect(regularBuyReducer(START, { type: "price", value: "256.35" })).toEqual({ ...START, price: "256.35", shares: "11", cost: "2821" });
  });

  it("還沒自己改股數或成交金額時改扣款_照新的扣款重估（5,000、258.70 元_19 股 4,916）", () => {
    expect(regularBuyReducer(START, { type: "amount", value: "5,000" })).toEqual({ ...START, amount: "5,000", shares: "19", cost: "4916" });
  });

  it("照券商 App 填了股數或成交金額之後改扣款_不再重估，留著填的", () => {
    const filled = regularBuyReducer(regularBuyReducer(START, { type: "shares", value: "19" }), { type: "cost", value: "4,916" });

    expect(regularBuyReducer(filled, { type: "amount", value: "5,010" })).toEqual({ price: "258.70", shares: "19", cost: "4,916", amount: "5,010", edited: true });
  });

  it("填過之後又改成交價_成交價是估算的依據，照它重估", () => {
    const filled = regularBuyReducer(START, { type: "cost", value: "2,800" });

    expect(regularBuyReducer(filled, { type: "price", value: "256.35" })).toEqual({ ...START, price: "256.35", shares: "11", cost: "2821", edited: false });
  });

  it("成交價讀不出數字（打到一半或空白）_股數與成交金額留著", () => {
    expect(regularBuyReducer(START, { type: "price", value: "25a" })).toEqual({ ...START, price: "25a" });
    expect(regularBuyReducer(START, { type: "price", value: "" })).toEqual({ ...START, price: "" });
  });
});
