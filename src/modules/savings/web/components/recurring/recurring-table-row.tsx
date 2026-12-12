"use client";

import type { ReactNode } from "react";
import { StatusChip } from "@/core/ui/status-chip";
import { formatTwd } from "../../../lib/money";
import { monthlyAverage } from "../../../lib/recurring";
import { overdueBadge, plannedAmount, recurringNextLines } from "../../format";
import type { RecurringFormOptions, RecurringGroup, RecurringRowView } from "../../recurring-view";
import type { SalaryAccountOption } from "../forms/options";
import { IconTile, Ticker } from "../visuals";
import { RecurringDueButtons, RecurringEditDialog, RecurringMenu, RecurringSettleDialog, RecurringSwitch, useRecurringRow } from "./recurring-row-controls";

type RecurringTableRowProps = {
  row: RecurringRowView;
  group: RecurringGroup;
  title: string;
  /** 定期定額在名稱前面寫股票代號 */
  symbol?: string | null;
  /** 名稱下面寫是哪一種 篩選了或名稱就是種類時不寫 */
  kindLabel: string | null;
  form: RecurringFormOptions;
  /** 薪水入帳並分配要的帳戶 */
  salaryAccounts: SalaryAccountOption[];
  /** 從別頁的修改連過來 打開一次修改的視窗 */
  openFromLink: boolean;
  /** 列下面多的一排 例如薪水的分配 */
  children?: ReactNode;
};

/**
 * 總表的一列 點名稱修改 啟用開關在 ⋮ 左邊
 * 到期的按鈕接在那一期的日期下面 不另外佔一欄 大部分的列不用處理
 */
export function RecurringTableRow({ row, group, title, symbol = null, kindLabel, form, salaryAccounts, openFromLink, children }: RecurringTableRowProps) {
  // 薪水與定期定額的略過收在 ⋮ 訂閱與其他照規則只有舊資料會到期 兩個按鈕都在列上
  const controls = useRecurringRow(row, { openFromLink, skipOnRow: group === "subscription" || group === "other" });
  const { editTrigger, badge, fade } = controls;
  const { due, draft } = row;
  const amountText = plannedAmount(row.kind, row.amount);
  const next = recurringNextLines(row, form.today);

  return (
    <li className="fin-rec-row card-row">
      <span className={`fin-rec-icon ${fade}`}>
        <IconTile name={row.icon} size="sm" />
      </span>
      <div className={`fin-rec-name ${fade}`}>
        <button {...editTrigger} className="group flex min-w-0 cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 rounded-lg text-left">
          <span className="sr-only">修改：</span>
          {symbol && <Ticker symbol={symbol} />}
          <span className="font-semibold break-words text-ink underline-offset-4 group-hover:underline">{title}</span>
          {badge && <span className="chip">{badge}</span>}
        </button>
        {kindLabel && <span className="text-sm text-ink-soft">{kindLabel}</span>}
      </div>
      <div className="fin-rec-meta">
        <span className={`fin-rec-account break-words text-ink ${fade}`}>{row.accountText}</span>
        <div className="fin-rec-when">
          {/* 只在空格與括號前換行 遇假日延後這種詞才不會被拆開 */}
          <span className={`break-keep wrap-anywhere text-ink ${fade}`}>{row.when}</span>
          {/* 到期時日期與按鈕排在同一行 放不下才換行 */}
          {due ? (
            <div className="fin-rec-due">
              {next.map((line) => (
                <span key={line} className="font-medium whitespace-nowrap text-ink fin-num tabular-nums">
                  {line}
                </span>
              ))}
              {due.status === "overdue" && <StatusChip badge={overdueBadge(due.daysLeft)} />}
              <RecurringDueButtons controls={controls} className="btn-primary btn-sm" />
            </div>
          ) : (
            next.map((line) => (
              <span key={line} className="text-ink-soft fin-num tabular-nums">
                {line}
              </span>
            ))
          )}
        </div>
      </div>
      {/* 不是每月一次的另外寫每月平均 最下面的合計照它算 */}
      <div className={`fin-rec-amount ${fade}`}>
        <span className={`font-semibold fin-num tabular-nums ${row.kind === "income" ? "fin-up" : "text-ink"}`}>{amountText}</span>
        {draft.intervalMonths !== 1 && <span className="text-sm text-ink-soft fin-num tabular-nums">平均每月 {formatTwd(monthlyAverage([draft]))}</span>}
      </div>
      <span className="fin-rec-switch">
        <RecurringSwitch controls={controls} />
      </span>
      <span className="fin-rec-more">
        <RecurringMenu controls={controls} amountText={amountText} />
      </span>
      {children && <div className="fin-rec-extra">{children}</div>}
      <RecurringEditDialog controls={controls} form={form} />
      <RecurringSettleDialog controls={controls} form={form} salaryAccounts={salaryAccounts} />
    </li>
  );
}
