import Link from "next/link";
import { formatTwd } from "../../../lib/money";
import type { CategoryBar } from "../../overview-view";
import { Meter } from "./meter";

/**
 * 總覽的本月分類支出 一個分類一條橫條 點一列到紀錄頁篩好那個分類
 * 夠寬時名稱 橫條 金額排成一列 窄的時候橫條換到下一行
 */
export function CategoryBarList({ bars }: { bars: readonly CategoryBar[] }) {
  return (
    <ul className="card-list @container">
      {bars.map((bar) => (
        <li key={bar.key}>
          <Link
            href={bar.href}
            className="card-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-2.5 transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2 @lg:grid-cols-[9rem_minmax(0,1fr)_auto]"
          >
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className="font-medium break-words text-ink">{bar.name}</span>
              {bar.over > 0 && <span className="text-sm font-medium text-ink">超過 {formatTwd(bar.over)}</span>}
            </span>
            <span className="text-right tabular-nums @lg:col-start-3 @lg:row-start-1">
              <span className="font-medium text-ink">{formatTwd(bar.spent)}</span>
              {bar.budget !== null && <span className="text-ink-soft"> / {formatTwd(bar.budget)}</span>}
            </span>
            <Meter percent={bar.percent} over={bar.overBudget} className="col-span-2 h-2 @lg:col-span-1 @lg:col-start-2 @lg:row-start-1" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
