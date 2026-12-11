"use client";

import Link from "next/link";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { Icon } from "@/core/ui/icon";
import { MoreMenu } from "@/core/ui/more-menu";
import { StatusChip } from "@/core/ui/status-chip";
import type { ChecklistState } from "../../../lib/checklist";
import type { DateKey } from "../../../lib/dates";
import type { ChecklistRow } from "../../overview-view";
import { editRecurringPath } from "../../paths";
import type { PendingAction, PendingEntry } from "../../pending-view";
import { BillForm } from "../accounts/card-bill";
import { PayCardForm } from "../accounts/pay-card-form";
import type { AccountOption, CategoryOption, SalaryAccountOption } from "../forms/options";
import { SalaryForm } from "../forms/salary-dialog";
import { ConfirmForm } from "../pending/confirm-form";
import { SkipButton } from "../row-controls";

const ACTION_LABELS: Record<PendingAction, string> = { bill: "填帳單", pay: "已繳", confirm: "確認", allocate: "入帳並分配" };

const FINISHED: readonly ChecklistState[] = ["done", "auto-done", "skipped"];

export type MonthChecklistProps = {
  rows: ChecklistRow[];
  /** 繳卡費能選的存款帳戶 */
  payFromAccounts: AccountOption[];
  /** 入帳並分配的入帳與轉入帳戶 */
  salaryAccounts: SalaryAccountOption[];
  /** 薪水的分類與帳單差額的分類 */
  categories: CategoryOption[];
  today: DateKey;
};

/**
 * 這個月的事一件一列 像帳本 日期在最前面 下一件的日期是強調色 逾期的整列淡淡的橙色
 * 做完的留著 顏色淡一點 要處理的那一列有一顆按鈕
 */
export function MonthChecklist({ rows, ...context }: MonthChecklistProps) {
  const nextKey = rows.find((row) => !FINISHED.includes(row.state) && row.state !== "auto")?.key;
  return (
    <ul className="fin-checklist">
      {rows.map((row) => (
        <ChecklistItemRow key={row.key} row={row} next={row.key === nextKey} {...context} />
      ))}
    </ul>
  );
}

/** 處理完按鈕會不見 結果用提示視窗 焦點交給外面的卡片 */
function ChecklistItemRow({ row, next, payFromAccounts, salaryAccounts, categories, today }: { row: ChecklistRow; next: boolean } & Omit<MonthChecklistProps, "rows">) {
  const dialog = useDialog();
  const finished = FINISHED.includes(row.state);
  const { entry } = row;
  const label = entry ? ACTION_LABELS[entry.row.action] : null;
  // 日期欄只放月日 結帳 截止 上個月這類字搬到下面一行 欄才窄得下
  const day = row.date.match(/\d+\/\d+/)?.[0] ?? row.date;
  const dateNote = row.date.replace(day, " ").replace(/\s+/g, " ").trim();

  return (
    <li data-next={next || undefined} data-state={row.state} className="fin-check">
      <span className="fin-check-date fin-num tabular-nums">
        {finished && <Icon name="circle-check" className="mr-1 inline size-3.5 align-[-0.125em]" />}
        {day}
      </span>
      <span className={`min-w-0 font-semibold break-words ${finished ? "text-ink-soft" : "text-ink"}`}>{row.title}</span>
      <span className={`text-right font-semibold fin-num tabular-nums ${finished ? "text-ink-soft" : "text-ink"}`}>{row.amountText}</span>
      {/* 還沒做的狀態是要看的 用深色 做完的跟名稱一起淡一點 */}
      <span className={`col-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm ${finished ? "text-ink-soft" : "text-ink"}`}>
        {dateNote && <span>{dateNote}</span>}
        {row.note}
        {row.badge && <StatusChip badge={row.badge} />}
      </span>
      <div className="flex items-center justify-end gap-1">
        {entry && label && (
          <>
            <button {...dialog.triggerProps} aria-label={`${label}：${row.title}`} className="btn-secondary btn-sm">
              {label}
            </button>
            {entry.rule ? <RuleMenu name={row.title} rule={entry.rule} /> : <span aria-hidden className="block size-9 pointer-coarse:size-11" />}
            <Dialog {...dialog.dialogProps} title={`${label}：${row.title}`} size={entry.salary ? "lg" : "md"}>
              <EntryDialog entry={entry} payFromAccounts={payFromAccounts} salaryAccounts={salaryAccounts} categories={categories} today={today} onDone={dialog.done} onCancel={dialog.close} />
            </Dialog>
          </>
        )}
      </div>
    </li>
  );
}

function EntryDialog({ entry, payFromAccounts, salaryAccounts, categories, today, onDone, onCancel }: { entry: PendingEntry; onDone: (message: string | undefined) => void; onCancel: () => void } & Omit<MonthChecklistProps, "rows">) {
  if (entry.bill) return <BillForm draft={entry.bill} categories={categories} accounts={payFromAccounts} today={today} onDone={onDone} onCancel={onCancel} />;
  if (entry.pay) return <PayCardForm draft={entry.pay} accounts={payFromAccounts} today={today} onDone={onDone} onCancel={onCancel} />;
  if (entry.confirm) return <ConfirmForm draft={entry.confirm} today={today} onDone={onDone} onCancel={onCancel} />;
  if (entry.salary) return <SalaryForm accounts={salaryAccounts} categories={categories} today={today} prefill={entry.salary} onDone={onDone} onCancel={onCancel} />;
  return null;
}

/** 修改打開每月固定頁的那一條 */
function RuleMenu({ name, rule }: { name: string; rule: NonNullable<PendingEntry["rule"]> }) {
  return (
    <MoreMenu label={`「${name}」的選項`}>
      <SkipButton name={name} ruleId={rule.ruleId} period={rule.period} inMenu />
      <Link href={editRecurringPath(rule.ruleId)} className="menu-item">
        <Icon name="pencil" className="size-4" />
        修改
      </Link>
    </MoreMenu>
  );
}
