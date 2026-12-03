import { formatSignedTwd, formatTwd } from "../../../lib/money";
import type { RecurringFigures } from "../../recurring-view";
import { KEY_FIGURES } from "../dashboard/layout";
import { FigureTile } from "../overview/key-figures";

/** 站長選的樣稿 每月固定頁最上面一排四格 跟總覽的重點數字同一個樣子 手機上兩欄兩列 */
export function RecurringFigureRow({ figures: { income, expense, subscription, regularBuy } }: { figures: RecurringFigures }) {
  return (
    <section aria-labelledby="fin-recurring-figures" className="min-w-0">
      <h2 id="fin-recurring-figures" className="sr-only">
        每個月固定的錢
      </h2>
      <dl className={KEY_FIGURES}>
        <FigureTile label="每月固定收入">{formatSignedTwd(income)}</FigureTile>
        <FigureTile label="每月固定支出">{formatTwd(expense)}</FigureTile>
        <FigureTile label="其中訂閱（平均每月）">{formatTwd(subscription)}</FigureTile>
        <FigureTile label="定期定額">{formatTwd(regularBuy)}</FigureTile>
      </dl>
    </section>
  );
}
