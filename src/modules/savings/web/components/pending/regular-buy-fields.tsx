"use client";

import { useId, useReducer } from "react";
import { formatSlashDate, type DateKey } from "../../../lib/dates";
import { amountFromText } from "../../../lib/validation";
import { priceFieldText } from "../../format";
import type { ConfirmDraft } from "../../pending-view";
import { AmountField, FieldLabel, TradeDateFields } from "../forms/fields";
import { SharesField } from "../investments/holding-forms";
import { regularBuyReducer, type RegularBuyEvent } from "./regular-buy-state";

type RegularBuyFieldsProps = {
  buy: NonNullable<ConfirmDraft["regularBuy"]>;
  /** 約定的金額 券商先扣的就是它 */
  amount: number;
  date: DateKey;
  today: DateKey;
};

const textOf = (value: number | undefined) => (value === undefined ? "" : String(value));

/**
 * 定期定額的成交價 股數 成交金額與扣款
 * 成交價先填收盤價 跟券商 App 不一樣時改它 股數與成交金額跟著重估 規則在 regularBuyReducer
 */
export function RegularBuyFields({ buy, amount: planned, date, today }: RegularBuyFieldsProps) {
  const priceId = useId();
  const [{ price, shares, cost, amount }, dispatch] = useReducer(regularBuyReducer, undefined, () => ({
    price: buy.closeCents === null ? "" : priceFieldText(buy.closeCents),
    shares: textOf(buy.estimate?.shares),
    cost: textOf(buy.estimate?.cost),
    amount: String(planned),
    edited: false,
  }));
  const change = (type: RegularBuyEvent["type"]) => (value: string) => dispatch({ type, value });

  const deducted = amountFromText(amount);
  const spent = amountFromText(cost);
  const refund = deducted !== null && spent !== null && deducted > spent ? deducted - spent : 0;
  const hint = buy.quoteDate === null || buy.closeCents === null ? "股價暫時無法讀取，請照券商 App 填" : `${formatSlashDate(buy.quoteDate)} 收盤價，跟券商 App 不同再改`;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <FieldLabel htmlFor={priceId} label="成交價" />
          <div className="relative flex items-center">
            <span aria-hidden className="pointer-events-none absolute left-3.5 font-semibold text-ink-soft">
              $
            </span>
            {/* 成交價只用來估股數與成交金額 伺服器不收 */}
            <input
              id={priceId}
              name="price"
              inputMode="decimal"
              autoComplete="off"
              value={price}
              onChange={(event) => dispatch({ type: "price", value: event.target.value })}
              aria-describedby={`${priceId}-hint`}
              data-autofocus
              className="input pl-8 text-right font-semibold fin-num tabular-nums"
            />
          </div>
          <p id={`${priceId}-hint`} className="text-sm text-ink">
            {hint}
          </p>
        </div>
        <SharesField value={shares} onValueChange={change("shares")} />
      </div>
      {/* 扣款的標籤有 i 圓圈比較高 對齊底部兩個輸入框才在同一條線 */}
      <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
        <AmountField name="cost" label="成交金額（含手續費）" value={cost} onValueChange={change("cost")} required />
        <AmountField name="amount" label="扣款" value={amount} onValueChange={change("amount")} required tip="券商在成交日的前一個營業日先扣，多的隔一個營業日退回" />
      </div>
      <TradeDateFields side="buy" defaultDate={date} prepay refund={refund} today={today} />
    </>
  );
}
