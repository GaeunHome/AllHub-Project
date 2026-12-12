"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { CardHeader } from "@/core/ui/page-header";
import { formatSlashDate } from "../../../lib/dates";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import { formatMonth, formatMonthShort, type MonthKey } from "../../../lib/month";
import type { MonthReview, ReviewTrade, ReviewValue } from "../../../lib/review";
import { TREND_DAYS } from "../../../lib/trend";
import { formatShares } from "../../format";
import { toneClass, toneOf } from "../dashboard/quote-strip";
import { Ticker } from "../visuals";

/**
 * 投資頁的每月回顧 一打開是這個月 只能切到還有每天市值記錄的月份
 * 每個月的數字在伺服器算好 切換時不用重新讀取 不給買賣建議
 */
export function MonthReviewCard({ reviews }: { reviews: readonly MonthReview[] }) {
  // 記月份不記第幾個 隔天最早的月份被清掉時還是停在選的那個月 不在了就回到這個月
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const found = reviews.findIndex((item) => item.month === picked);
  const index = found >= 0 ? found : reviews.length - 1;
  const review = reviews[index];
  if (!review) return null;
  const previous = reviews[index - 1];
  const next = reviews[index + 1];

  return (
    <section aria-labelledby="fin-review" className="card @container min-w-0 overflow-hidden p-0">
      <div className="px-4 pt-3.5 pb-3">
        <CardHeader
          id="fin-review"
          actions={
            // 窄的時候月份切換自己一行 標題才不會被擠成兩行
            <span className="flex w-full items-center justify-between gap-1 @sm:w-auto @sm:justify-start">
              <button type="button" className="icon-button" disabled={!previous} aria-label={previous ? `上一個月（${formatMonth(previous.month)}）` : "上一個月"} onClick={() => previous && setPicked(previous.month)}>
                <Icon name="chevron-left" className="size-4" />
              </button>
              <strong aria-live="polite" className="min-w-26 text-center text-sm font-semibold text-ink fin-num tabular-nums">
                {formatMonth(review.month)}
              </strong>
              <button type="button" className="icon-button" disabled={!next} aria-label={next ? `下一個月（${formatMonth(next.month)}）` : "下一個月"} onClick={() => next && setPicked(next.month)}>
                <Icon name="chevron-right" className="size-4" />
              </button>
            </span>
          }
        >
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            每月回顧
            <InfoTip label="每月回顧能看哪幾個月">每天的市值只留 {TREND_DAYS} 天，只能回顧還有記錄的月份</InfoTip>
          </span>
        </CardHeader>
      </div>
      <div className="stack px-4 pb-4">
        <ReviewFigures review={review} />
        {review.trades.length === 0 ? (
          <p className="text-ink">{`${review.current ? "這個月" : formatMonthShort(review.month)}沒有買賣`}</p>
        ) : (
          <ol aria-label={`${formatMonthShort(review.month)}的買賣`}>
            {review.trades.map((trade) => (
              <TradeRow key={trade.id} trade={trade} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

/** 市值是那天結束時的 這個月的目前市值寫收盤日 */
function valueFigure(value: ReviewValue | null, missing: string, live: boolean) {
  if (!value) return { amount: missing, sub: null };
  const sub = value.day === null ? null : live ? `${formatSlashDate(value.day)} 收盤` : formatSlashDate(value.day);
  return { amount: formatTwd(value.value), sub };
}

function ReviewFigures({ review }: { review: MonthReview }) {
  const start = valueFigure(review.start, "沒有記錄", false);
  const end = valueFigure(review.end, review.current ? "股價暫時無法讀取" : "沒有記錄", review.current);
  return (
    <dl className="fin-figs">
      <Figure label="月初市值" amount={start.amount} sub={start.sub} />
      <Figure label={review.current ? "目前市值" : "月底市值"} amount={end.amount} sub={end.sub} />
      <Figure
        label="市值變化"
        amount={review.change === null ? "—" : formatSignedTwd(review.change)}
        sub={
          <>
            <span>{review.netBuy < 0 ? `淨賣出 ${formatTwd(-review.netBuy)}` : `淨買進 ${formatTwd(review.netBuy)}`}</span>
            {review.move !== null && <span className={toneClass(toneOf(review.move))}>{`漲跌 ${formatSignedTwd(review.move)}`}</span>}
          </>
        }
      />
      <Figure label="已實現損益" amount={formatSignedTwd(review.realized)} tone={toneClass(toneOf(review.realized))} sub={review.sells > 0 ? `賣出 ${review.sells} 筆` : "沒有賣出"} />
    </dl>
  );
}

function Figure({ label, amount, sub, tone = "" }: { label: string; amount: string; sub: ReactNode; tone?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={`fin-num tabular-nums ${tone || "text-ink"}`}>{amount}</dd>
      {sub && <dd className="fin-num tabular-nums">{sub}</dd>}
    </div>
  );
}

/** 日期照成交日 賣出那筆多一行成本與已實現損益 手續費與證交稅沒有分開存 不寫 */
function TradeRow({ trade }: { trade: ReviewTrade }) {
  const sell = trade.side === "sell";
  return (
    <li className="fin-trade">
      <span className="text-ink-soft fin-num tabular-nums">{formatSlashDate(trade.date)}</span>
      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink">
        <span className={`shrink-0 ${sell ? "fin-down" : "fin-up"}`}>{sell ? "賣出" : "買進"}</span>
        {trade.symbol === null ? (
          <span className="min-w-0 truncate">已刪除的持股</span>
        ) : (
          <>
            <Ticker symbol={trade.symbol} />
            <span className="min-w-0 truncate">{trade.name}</span>
          </>
        )}
      </span>
      <span className="text-right font-semibold text-ink fin-num tabular-nums">{formatTwd(trade.amount)}</span>
      <span className="col-start-2 text-ink-soft fin-num tabular-nums">{formatShares(trade.shares)}</span>
      {sell && trade.cost !== null && trade.realized !== null && (
        <span className="fin-trade-realized">
          <span className="text-ink">{`已實現損益（成本 ${formatTwd(trade.cost)}）`}</span>
          <span className={`fin-num tabular-nums ${toneClass(toneOf(trade.realized))}`}>{formatSignedTwd(trade.realized)}</span>
        </span>
      )}
    </li>
  );
}
