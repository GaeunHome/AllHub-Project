import Link from "next/link";
import { formatTwd } from "../../../lib/money";
import type { CategoryBar } from "../../overview-view";
import { Meter } from "./meter";

/**
 * 總覽的本月分類支出 一個分類一條橫條 點一列到紀錄頁篩好那個分類
 * 夠寬時名稱 橫條 金額排成一列 窄的時候橫條換到下一行 超過預算的寫橙色
 */
export function CategoryBarList({ bars }: { bars: readonly CategoryBar[] }) {
  return (
    <ul className="card-list @container">
      {bars.map((bar) => (
        <li key={bar.key}>
          <Link
            href={bar.href}
            className="card-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2 transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2 @sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]"
          >
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="font-medium break-words text-ink">{bar.name}</span>
              {bar.over > 0 && <span className="fin-warn text-sm font-medium">超過 {formatTwd(bar.over)}</span>}
            </span>
            <span className="text-right text-sm fin-num tabular-nums @sm:col-start-3 @sm:row-start-1">
              <span className="font-medium text-ink">{formatTwd(bar.spent)}</span>
              {bar.budget !== null && <span className="text-ink-soft"> / {formatTwd(bar.budget)}</span>}
            </span>
            <Meter percent={bar.percent} over={bar.overBudget} className="col-span-2 h-1.5 @sm:col-span-1 @sm:col-start-2 @sm:row-start-1" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
