import { formatSlashDate } from "../../../lib/dates";
import { formatTwd } from "../../../lib/money";
import { profitText } from "../../format";
import type { InvestmentSummary } from "../../investments-view";
import { BannerFact, BannerFigure } from "../dashboard/banner-figure";

/** 放在橫幅裡 一個大數字 下面是成本與損益 讀不到股價時不寫損益 */
export function SummaryCard({ summary }: { summary: InvestmentSummary }) {
  return (
    <BannerFigure
      id="savings-investment-summary"
      label={summary.accounts > 1 ? `${summary.accounts} 個證券帳戶的總市值` : "總市值"}
      amount={summary.value}
      facts={
        <>
          <BannerFact label="成本">
            {formatTwd(summary.cost)}
          </BannerFact>
          {summary.priced ? (
            <BannerFact label="損益">
              {profitText(summary.profit, summary.profitPercent)}
            </BannerFact>
          ) : (
            <BannerFact label="股價">
              暫時無法讀取
            </BannerFact>
          )}
          {summary.priced && summary.quoteDate && (
            <BannerFact label="收盤日">
              {formatSlashDate(summary.quoteDate)}
            </BannerFact>
          )}
        </>
      }
    />
  );
}
