import type { ReactNode } from "react";
import { StatusChip } from "@/core/ui/status-chip";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import type { KeyFigures } from "../../overview-view";
import { KEY_FIGURES } from "../dashboard/layout";

/**
 * 站長同意的樣稿 一排四格 本月收入 支出 結餘與要先處理幾件
 * 結餘是負的寫成多花 才不會看成少了負號
 */
export function KeyFigureRow({ figures: { income, expense, saved, urgent, overdue } }: { figures: KeyFigures }) {
  return (
    <section aria-labelledby="fin-key-figures" className="min-w-0">
      <h2 id="fin-key-figures" className="sr-only">
        本月重點
      </h2>
      <dl className={KEY_FIGURES}>
        <FigureTile label="本月收入">{formatSignedTwd(income)}</FigureTile>
        <FigureTile label="本月支出">{formatTwd(expense)}</FigureTile>
        <FigureTile label={saved < 0 ? "本月多花" : "本月結餘"}>{saved < 0 ? formatTwd(-saved) : formatSignedTwd(saved)}</FigureTile>
        <FigureTile label="要先處理" attention status={overdue > 0 && <StatusChip badge={{ label: `${overdue} 件逾期`, tone: "danger" }} />}>
          {urgent} 件
        </FigureTile>
      </dl>
    </section>
  );
}

/** 一排數字裡的一格 每月固定頁也用 attention 是要先處理那一格 淡淡的主色 status 是數字下面的標籤 */
export function FigureTile({ label, attention = false, status, children }: { label: string; attention?: boolean; status?: ReactNode; children: ReactNode }) {
  return (
    <div className={`card flex min-w-0 flex-col gap-1.5 ${attention ? "fin-attention" : ""}`.trim()}>
      <dt className="font-semibold text-ink">{label}</dt>
      <dd className="text-xl font-bold tracking-tight text-ink tabular-nums sm:text-2xl">{children}</dd>
      {status && <dd className="flex">{status}</dd>}
    </div>
  );
}
