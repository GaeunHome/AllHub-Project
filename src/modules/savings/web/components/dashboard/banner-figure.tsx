import type { ReactNode } from "react";
import { formatTwd } from "../../../lib/money";
import { BANNER_FACTS, BANNER_HERO } from "./layout";

/**
 * 橫幅裡的一個大數字 下面一排半透明的小格寫各類的合計 總覽與投資共用
 * facts 是 BannerFact 一格一個
 */
export function BannerFigure({ id, label, amount, facts }: { id: string; label: string; amount: number; facts?: ReactNode }) {
  return (
    <section aria-labelledby={id} className={BANNER_HERO}>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="font-medium text-white/90">
          {label}
        </h2>
        <p className="fin-figure text-4xl font-bold tracking-tight tabular-nums sm:text-6xl">{formatTwd(amount)}</p>
      </div>
      {facts && <dl className={BANNER_FACTS}>{facts}</dl>}
    </section>
  );
}

/** 一格是標籤加值 半透明的玻璃 手機上兩格才放得下一列 */
export function BannerFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fin-banner-fact flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm sm:text-base">
      <dt className="text-white/85">{label}</dt>
      <dd className="font-semibold text-white tabular-nums">{children}</dd>
    </div>
  );
}
