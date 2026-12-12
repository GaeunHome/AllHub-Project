"use client";

import { InfoTip } from "@/core/ui/info-tip";
import { daysBetween, formatDay, formatSlashDate, type DateKey } from "../../../lib/dates";
import { formatNumber, formatTwd } from "../../../lib/money";
import { dateToMonth } from "../../../lib/month";
import type { AssetTrendPoint } from "../../../lib/trend";
import type { TradeDay } from "../../../service/flows";
import { monthRecordsHref } from "../../paths";
import { assetChart } from "./asset-trend-model";
import { BarChart, type ChartAxis } from "./bar-chart";

// 90 根時每一欄很窄 底下的日期從今天往回每 21 天寫一個 跟以前 60 根每 14 天一樣疏
const LABEL_EVERY = 21;

/** 點一天到紀錄頁看那天的那個月 紀錄頁照月份篩 */
const dayAxis = (today: DateKey): ChartAxis<AssetTrendPoint> => ({
  key: (point) => point.day,
  tick: (point) => daysBetween(point.day, today) % LABEL_EVERY === 0 && <span className="fin-chart-day">{formatSlashDate(point.day)}</span>,
  current: (point) => point.day === today,
  href: (point) => monthRecordsHref(dateToMonth(point.day), dateToMonth(today)),
});

const investmentText = (point: AssetTrendPoint) => `${formatTwd(point.investment)}${point.atCost ? "（照成本）" : ""}`;

const tradeText = (trade: TradeDay) => `${trade.shares > 0 ? "買進" : "賣出"} ${trade.symbol} ${formatNumber(Math.abs(trade.shares))} 股`;

/**
 * 使用者選的近 90 天每天一根疊起來的長條 下面是存款 上面是投資 頂端就是總資產 使用者要的沒有表格檢視
 * 有買賣的那天在長條下面標一個記號 買是紅 賣是綠 滑過寫出買賣了什麼
 */
export function AssetTrendChart({ points, today, trades = [] }: { points: AssetTrendPoint[]; today: DateKey; trades?: readonly TradeDay[] }) {
  const chart = assetChart(points);
  const byDay = Map.groupBy(trades, (trade) => trade.date);
  return (
    <BarChart
      title="資產走勢"
      actions={<InfoTip label="資產走勢的說明">近 90 天每天一根，存款照紀錄回推，投資沒記到市值的日子用買進成本</InfoTip>}
      points={points}
      axis={dayAxis(today)}
      scale={chart.scale}
      empty={chart.empty ? "還沒有存款或投資" : null}
      minColumn="0.375rem"
      bars={(_, i) => {
        const column = chart.columns[i];
        return (
          <>
            <span className="fin-bar fin-bar-stack" style={{ height: `${column.height}%` }}>
              <span className="fin-bar-investment" style={{ flexGrow: column.investmentShare }} />
              <span className="fin-bar-deposit" style={{ flexGrow: column.depositShare }} />
            </span>
            {byDay.has(points[i].day) && <span className="fin-trade-mark" data-side={byDay.get(points[i].day)?.some((trade) => trade.shares > 0) ? "buy" : "sell"} />}
          </>
        );
      }}
      readout={(point) => <Readout point={point} trades={point ? (byDay.get(point.day) ?? []) : []} />}
      label={(point) => {
        const traded = (byDay.get(point.day) ?? []).map(tradeText).join("，");
        return `${formatDay(point.day)}：總資產 ${formatTwd(point.total)}，存款 ${formatTwd(point.deposit)}，投資 ${investmentText(point)}${traded ? `，${traded}` : ""}，查看這個月的紀錄`;
      }}
    />
  );
}

/** 平常只是圖例 滑過或鍵盤移到哪一天才寫金額與那天的買賣 */
function Readout({ point, trades }: { point: AssetTrendPoint | null; trades: readonly TradeDay[] }) {
  return (
    <p className="fin-readout">
      {point && (
        <span className="fin-readout-month">
          {formatDay(point.day)} 總資產 <strong>{formatTwd(point.total)}</strong>
        </span>
      )}
      <span className="fin-readout-item">
        <span className="fin-key fin-key-deposit" aria-hidden="true" />
        存款{point && <strong>{formatTwd(point.deposit)}</strong>}
      </span>
      <span className="fin-readout-item">
        <span className="fin-key fin-key-investment" aria-hidden="true" />
        投資{point && <strong>{formatTwd(point.investment)}</strong>}
        {point?.atCost && "（照成本）"}
      </span>
      {trades.map((trade, i) => (
        <span key={i} className={`fin-readout-item ${trade.shares > 0 ? "fin-up" : "fin-down"}`}>
          {tradeText(trade)}
        </span>
      ))}
    </p>
  );
}
