import { estimateRegularBuy } from "../../../lib/holdings";
import { priceToCents } from "../../../lib/quotes";
import { amountFromText } from "../../../lib/validation";

// 確認定期定額的視窗 欄位都是打字中的原樣 送出時才由伺服器檢查

/** edited 是照券商 App 改過股數或成交金額 改扣款時就不再蓋掉 */
export type RegularBuyState = { price: string; shares: string; cost: string; amount: string; edited: boolean };

export type RegularBuyEvent = { type: "price" | "shares" | "cost" | "amount"; value: string };

/** 成交價或扣款讀不出數字時估不出來 回 null 留著原本的 */
function reestimate(state: RegularBuyState): Pick<RegularBuyState, "shares" | "cost"> | null {
  const estimate = estimateRegularBuy(amountFromText(state.amount) ?? 0, priceToCents(state.price));
  return estimate && { shares: String(estimate.shares), cost: String(estimate.cost) };
}

/** 成交價是估算的依據 改了一定重估 扣款只在還沒自己改過時重估 */
export function regularBuyReducer(state: RegularBuyState, event: RegularBuyEvent): RegularBuyState {
  switch (event.type) {
    case "price": {
      const next = { ...state, price: event.value };
      const estimate = reestimate(next);
      return estimate ? { ...next, ...estimate, edited: false } : next;
    }
    case "amount": {
      const next = { ...state, amount: event.value };
      const estimate = state.edited ? null : reestimate(next);
      return estimate ? { ...next, ...estimate } : next;
    }
    case "shares":
      return { ...state, shares: event.value, edited: true };
    case "cost":
      return { ...state, cost: event.value, edited: true };
  }
}
