"use client";

import type { ReactNode } from "react";
import { StatusChip } from "@/core/ui/status-chip";
import { overdueBadge, recurringNext } from "../../format";
import type { RecurringFormOptions, RecurringRowView } from "../../recurring-view";
import type { SalaryAccountOption } from "../forms/options";
import { Lines, Ticker } from "../visuals";
import { RecurringDueButtons, RecurringEditDialog, RecurringMenu, RecurringSettleDialog, RecurringSwitch, useRecurringRow } from "./recurring-row-controls";

type RecurringRowProps = {
  row: RecurringRowView;
  /** 名稱前面的圓形圖示 */
  leading: ReactNode;
  title: string;
  /** 定期定額在名稱前面寫股票代號 */
  symbol?: string | null;
  /** 名稱下面的排程 一件一行 */
  schedule: readonly string[];
  amountText: string;
  form: RecurringFormOptions;
  /** 薪水入帳並分配要的帳戶 */
  salaryAccounts?: SalaryAccountOption[];
  /** 到期時略過放在列上 不然收在 ⋮ */
  skipOnRow?: boolean;
  /** 從別頁的修改連過來 打開一次修改的視窗 */
  openFromLink?: boolean;
  /** 列下面多的一行 例如薪水的分配 */
  children?: ReactNode;
};

// 手機左邊名稱與排程 右邊金額與下一期 再來是開關與 ⋮ 圖示讓位給名稱 到期的按鈕排在下面
// 寬螢幕一欄一件事 欄寬只有名稱與帳戶會伸縮 四區的卡片一樣寬 欄位就對得齊
const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-2 gap-y-2 py-3 pr-3 pl-5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] sm:gap-x-3 sm:pr-4 sm:pl-6 lg:grid-cols-[2rem_minmax(0,1.6fr)_minmax(0,1fr)_6.5rem_8rem_9rem_auto_auto] lg:gap-x-4";

/** 點名稱修改 到期的動作與啟用開關直接放在列上 刪除收在 ⋮ */
export function RecurringRow({ row, leading, title, symbol, schedule, amountText, form, salaryAccounts = [], skipOnRow = false, openFromLink = false, children }: RecurringRowProps) {
  const controls = useRecurringRow(row, { openFromLink, skipOnRow });
  const { editTrigger, badge, fade } = controls;
  const { due } = row;
  const overdue = due?.status === "overdue";
  const next = recurringNext(row);

  return (
    <li className={ROW}>
      <span className="hidden sm:col-start-1 sm:row-start-1 sm:block">{leading}</span>
      {/* 手機上名稱 排程與帳戶疊在同一欄 寬螢幕帳戶自己一欄 */}
      <div className="col-start-1 row-start-1 flex min-w-0 flex-col gap-0.5 sm:col-start-2 lg:contents">
        <button {...editTrigger} className={`group flex min-w-0 cursor-pointer flex-col items-start gap-0.5 rounded-lg text-left lg:col-start-2 lg:row-start-1 ${fade}`}>
          <span className="sr-only">修改：</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {symbol && <Ticker symbol={symbol} />}
            <span className="font-semibold break-words text-ink underline-offset-4 group-hover:underline">{title}</span>
            {badge && <span className="chip">{badge}</span>}
            {overdue && due && <StatusChip badge={overdueBadge(due.daysLeft)} />}
          </span>
          <span className="text-sm break-words text-ink-soft">
            <Lines lines={schedule} />
          </span>
        </button>
        <span className={`text-sm break-words text-ink-soft lg:col-start-3 lg:row-start-1 lg:text-ink ${fade}`}>{row.accountText}</span>
      </div>
      {/* 金額在前 報讀器先念多少錢 寬螢幕下一期排在金額左邊 */}
      <div className="col-start-2 row-start-1 flex flex-col items-end gap-0.5 text-right sm:col-start-3 lg:contents">
        <span className={`font-semibold text-ink fin-num tabular-nums lg:col-start-5 lg:row-start-1 lg:text-right ${fade}`}>{amountText}</span>
        {next.length > 0 && (
          <span className="text-sm text-ink-soft fin-num tabular-nums lg:col-start-4 lg:row-start-1 lg:text-right lg:text-ink">
            <Lines lines={next} />
          </span>
        )}
      </div>
      {due && (
        <div className="button-row col-[1/3] row-start-2 sm:col-[2/4] lg:col-[6/7] lg:row-start-1 lg:justify-end">
          <RecurringDueButtons controls={controls} className="btn-secondary btn-sm" />
        </div>
      )}
      <span className="col-start-3 row-start-1 sm:col-start-4 lg:col-start-7">
        <RecurringSwitch controls={controls} />
      </span>
      <span className="col-start-4 row-start-1 sm:col-start-5 lg:col-start-8">
        <RecurringMenu controls={controls} amountText={amountText} />
      </span>
      {children && <div className={`col-[1/-1] sm:col-[2/-1] lg:row-start-2 ${due ? "row-start-3" : "row-start-2"}`}>{children}</div>}
      <RecurringEditDialog controls={controls} form={form} />
      <RecurringSettleDialog controls={controls} form={form} salaryAccounts={salaryAccounts} />
    </li>
  );
}
