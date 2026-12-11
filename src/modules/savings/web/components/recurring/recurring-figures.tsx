import { formatSignedTwd, formatTwd } from "../../../lib/money";
import type { RecurringFigures } from "../../recurring-view";
import { Quote, toneOf } from "../dashboard/quote-strip";

/** 每月固定頁最上面的報價列 四格一樣寬 收入照漲的紅 手機上兩欄兩列 */
export function RecurringFigureRow({ figures: { income, expense, subscription, regularBuy } }: { figures: RecurringFigures }) {
  return (
    <section aria-labelledby="fin-recurring-figures" className="min-w-0">
      <h2 id="fin-recurring-figures" className="sr-only">
        每個月固定的錢
      </h2>
      <dl className="fin-quotes fin-quotes-even">
        <Quote label="每月固定收入" tone={toneOf(income)}>
          {formatSignedTwd(income)}
        </Quote>
        <Quote label="每月固定支出">{formatTwd(expense)}</Quote>
        <Quote label="其中訂閱（平均每月）">{formatTwd(subscription)}</Quote>
        <Quote label="定期定額">{formatTwd(regularBuy)}</Quote>
      </dl>
    </section>
  );
}
