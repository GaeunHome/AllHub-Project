"use client";

import type { ReactNode } from "react";
import { DeleteMenuItem } from "@/core/ui/delete-menu-item";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { MoreMenu } from "@/core/ui/more-menu";
import { StatusChip } from "@/core/ui/status-chip";
import { formatTwd } from "../../../lib/money";
import { monthlyAverage } from "../../../lib/recurring";
import { deleteRecurringAction, setRecurringActiveAction } from "../../actions-recurring";
import { overdueBadge, plannedAmount, recurringNextLines } from "../../format";
import { choosableAccounts } from "../../form-math";
import { SAVINGS_PATHS } from "../../paths";
import type { RecurringFormOptions, RecurringGroup, RecurringRowView } from "../../recurring-view";
import type { SalaryAccountOption } from "../forms/options";
import { RecurringForm } from "../forms/recurring-form";
import { SalaryForm } from "../forms/salary-dialog";
import { ConfirmForm } from "../pending/confirm-form";
import { ActiveSwitch, DialogMenuItem, SkipButton } from "../row-controls";
import { useLinkedTrigger } from "../settings/open-from-link";
import { IconTile, Ticker } from "../visuals";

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
  const edit = useDialog();
  const settle = useDialog();
  const editTrigger = useLinkedTrigger(edit, openFromLink, SAVINGS_PATHS.recurring);
  const { due, draft } = row;
  const settleLabel = due?.salary ? "入帳並分配" : "確認";
  // 薪水與定期定額的略過收在 ⋮ 訂閱與其他照規則只有舊資料會到期 兩個按鈕都在列上
  const skipOnRow = group === "subscription" || group === "other";
  // 報讀器與確認視窗用規則的名稱 定期定額沒取名時是代號加定期定額
  const name = row.title;
  const amountText = plannedAmount(row.kind, row.amount);
  const badge = row.paused === "rule" ? "已停用" : row.paused === "account" ? "帳戶已停用" : null;
  const next = recurringNextLines(row, form.today);
  // 停用的淡一點 開關與按鈕不跟著變淡 寬螢幕帳戶與週期的外層是 contents 所以淡化寫在每一格上
  const fade = row.paused ? "opacity-60" : "";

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
              <button {...settle.triggerProps} aria-label={`${settleLabel}：${name}`} className="btn-primary btn-sm">
                {settleLabel}
              </button>
              {skipOnRow && <SkipButton name={name} ruleId={row.id} period={due.period} />}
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
        <ActiveSwitch action={setRecurringActiveAction} id={row.id} active={draft.active} name={name} pausedHint="停用後不會再記帳或提醒，已經記好的紀錄會留著" />
      </span>
      <span className="fin-rec-more">
        <MoreMenu label={`「${name}」的選項`}>
          <DialogMenuItem trigger={edit.triggerProps} icon="pencil" label="修改" />
          {due && !skipOnRow && <SkipButton name={name} ruleId={row.id} period={due.period} inMenu />}
          <DeleteMenuItem
            action={deleteRecurringAction}
            fields={{ id: row.id }}
            confirmMessage={`確定刪除「${name} ${amountText}」？已經記好的紀錄會留著。`}
            label="刪除"
            deletedMessage={`已刪除「${name}」`}
          />
        </MoreMenu>
      </span>
      {children && <div className="fin-rec-extra">{children}</div>}
      <Dialog {...edit.dialogProps} title={`修改「${name}」`}>
        <RecurringForm
          rule={draft}
          accounts={choosableAccounts(form.accounts, draft.accountId, draft.counterAccountId)}
          categories={form.categories}
          holdings={choosableAccounts(form.holdings, draft.holdingId)}
          today={form.today}
          onDone={edit.done}
          onCancel={edit.close}
        />
      </Dialog>
      {due && (
        <Dialog {...settle.dialogProps} title={`${settleLabel}：${name}`} size={due.salary ? "lg" : "md"}>
          {due.confirm && <ConfirmForm draft={due.confirm} today={form.today} onDone={settle.done} onCancel={settle.close} />}
          {due.salary && <SalaryForm accounts={salaryAccounts} categories={form.categories} today={form.today} prefill={due.salary} onDone={settle.done} onCancel={settle.close} />}
        </Dialog>
      )}
    </li>
  );
}
