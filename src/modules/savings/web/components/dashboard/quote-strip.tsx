import type { ReactNode } from "react";
import { formatSignedTwd, formatTwd } from "../../../lib/money";

/** 漲跌照台股紅漲綠跌 警示是橙色 */
export type QuoteTone = "up" | "down" | "warn";

const TONE_CLASS: Record<QuoteTone, string> = { up: "fin-up", down: "fin-down", warn: "fin-warn" };

/** 正的是漲 負的是跌 0 不上色 */
export function toneOf(amount: number): QuoteTone | undefined {
  return amount > 0 ? "up" : amount < 0 ? "down" : undefined;
}

export const toneClass = (tone: QuoteTone | undefined): string => (tone ? TONE_CLASS[tone] : "");

/**
 * 標題列下面的報價列 第一格是這一頁的主角 後面一格一個合計 總覽與投資共用
 * facts 是 Quote 一格一個
 */
export function QuoteStrip({ id, label, tag, amount, sub, facts }: { id: string; label: string; tag?: ReactNode; amount: number; sub?: ReactNode; facts?: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <dl className="fin-quotes">
        <div className="fin-quote fin-quote-lead">
          <dt>
            <span id={id}>{label}</span>
            {tag}
          </dt>
          <dd className="fin-quote-value">{formatTwd(amount)}</dd>
          {sub && <dd className="fin-quote-sub">{sub}</dd>}
        </div>
        {facts}
      </dl>
    </section>
  );
}

/** 一格是標籤 數字與下面一行小字 */
export function Quote({ label, tag, tone, sub, children }: { label: string; tag?: ReactNode; tone?: QuoteTone; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="fin-quote">
      <dt>
        {label}
        {tag}
      </dt>
      <dd className={`fin-quote-value ${toneClass(tone)}`}>{children}</dd>
      {sub && <dd className="fin-quote-sub">{sub}</dd>}
    </div>
  );
}

/** 資料的日期或來源 小小的等寬字框 */
export function QuoteTag({ children }: { children: ReactNode }) {
  return <span className="fin-tag">{children}</span>;
}

/** 比昨天漲跌多少 箭頭只給眼睛看 報讀器念正負號 base 是 0 或負的時候不寫百分比 */
export function Change({ amount, base }: { amount: number; base: number }) {
  const tone = toneOf(amount);
  const percent = base > 0 ? ` ${amount >= 0 ? "+" : ""}${((amount / base) * 100).toFixed(2)}%` : "";
  return (
    <span className={toneClass(tone)}>
      {tone && <span aria-hidden="true">{tone === "up" ? "▲ " : "▼ "}</span>}
      {formatSignedTwd(amount)}
      {percent}
    </span>
  );
}
