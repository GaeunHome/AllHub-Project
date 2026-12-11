import Link from "next/link";
import { Icon } from "@/core/ui/icon";
import { CardHeader } from "@/core/ui/page-header";
import { formatSlashDate, latestOf } from "../../../lib/dates";
import { formatNumber, formatSignedTwd, formatTwd } from "../../../lib/money";
import type { HoldingView } from "../../account-details";
import { formatSignedPercent, priceText } from "../../format";
import { SAVINGS_PATHS } from "../../paths";
import { QuoteTag, toneClass, toneOf } from "../dashboard/quote-strip";
import { Ticker } from "../visuals";

/** 均價到小數兩位 跟收盤一樣寫成分 */
const averageCents = (holding: HoldingView) => Math.round((holding.cost * 100) / holding.shares);

/**
 * 總覽的持股表 照市值由大到小 買賣在投資頁
 * 手機只留名稱 市值與損益 股數與收盤寫在名稱下面
 */
export function HoldingsTable({ rows }: { rows: readonly HoldingView[] }) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const quoteDate = latestOf(rows.map((row) => row.quoteDate));
  return (
    <section aria-labelledby="fin-holdings" className="card min-w-0 overflow-hidden p-0">
      <div className="px-4 pt-3.5 pb-3">
        <CardHeader
          id="fin-holdings"
          actions={
            <span className="flex items-center gap-3">
              <span className="text-sm text-ink-soft">
                市值 <span className="font-semibold text-ink fin-num tabular-nums">{formatTwd(total)}</span>
              </span>
              <Link href={SAVINGS_PATHS.investments} className="card-header-link">
                買賣
                <Icon name="chevron-right" className="size-4" />
              </Link>
            </span>
          }
        >
          <span className="inline-flex items-center gap-2">
            持股
            {quoteDate && <QuoteTag>{formatSlashDate(quoteDate)} 收盤</QuoteTag>}
          </span>
        </CardHeader>
      </div>
      <div className="overflow-x-auto">
        <table className="fin-ledger">
          <thead>
            <tr>
              <th scope="col">代號 名稱</th>
              <th scope="col" className="hidden sm:table-cell">
                股數
              </th>
              <th scope="col" className="hidden sm:table-cell">
                收盤
              </th>
              <th scope="col" className="hidden 2xl:table-cell">
                均價
              </th>
              <th scope="col">市值</th>
              <th scope="col">損益</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <Ticker symbol={row.symbol} />
                    <span className="min-w-0 break-words">{row.name}</span>
                  </span>
                  <span className="mt-0.5 block text-xs font-normal text-ink-soft fin-num tabular-nums sm:hidden">
                    {formatNumber(row.shares)} 股 收盤 {row.closeCents === null ? "—" : priceText(row.closeCents)}
                  </span>
                </th>
                <td className="hidden sm:table-cell">{formatNumber(row.shares)}</td>
                <td className="hidden sm:table-cell">{row.closeCents === null ? "—" : priceText(row.closeCents)}</td>
                <td className="hidden text-ink-soft 2xl:table-cell">{priceText(averageCents(row))}</td>
                <td>{formatTwd(row.value)}</td>
                <td className={row.priced ? toneClass(toneOf(row.profit)) : ""}>
                  {row.priced ? (
                    <>
                      {formatSignedTwd(row.profit)}
                      {row.profitPercent !== null && <span className="block text-xs">{formatSignedPercent(row.profitPercent)}</span>}
                    </>
                  ) : (
                    "暫時無法讀取"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
