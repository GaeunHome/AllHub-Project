import { formatSlashDate } from "../../../lib/dates";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import { formatSignedPercent } from "../../format";
import type { InvestmentSummary } from "../../investments-view";
import { Quote, QuoteStrip, QuoteTag, toneOf } from "../dashboard/quote-strip";

/** 報價列 第一格是總市值 後面是成本與損益 讀不到股價時不寫損益 */
export function SummaryCard({ summary }: { summary: InvestmentSummary }) {
  return (
    <QuoteStrip
      id="savings-investment-summary"
      label={summary.accounts > 1 ? `${summary.accounts} 個證券帳戶的總市值` : "總市值"}
      tag={summary.priced && summary.quoteDate && <QuoteTag>{formatSlashDate(summary.quoteDate)} 收盤</QuoteTag>}
      amount={summary.value}
      facts={
        <>
          <Quote label="成本">{formatTwd(summary.cost)}</Quote>
          {summary.priced ? (
            <Quote label="損益" tone={toneOf(summary.profit)} sub={summary.profitPercent === null ? undefined : formatSignedPercent(summary.profitPercent)}>
              {formatSignedTwd(summary.profit)}
            </Quote>
          ) : (
            <Quote label="股價">暫時無法讀取</Quote>
          )}
        </>
      }
    />
  );
}
