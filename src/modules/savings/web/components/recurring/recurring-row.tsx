"use client";

import type { ReactNode } from "react";
import { DeleteMenuItem } from "@/core/ui/delete-menu-item";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { MoreMenu } from "@/core/ui/more-menu";
import { StatusChip } from "@/core/ui/status-chip";
import { deleteRecurringAction, setRecurringActiveAction } from "../../actions-recurring";
import { overdueBadge, recurringNext } from "../../format";
import { choosableAccounts } from "../../form-math";
import { SAVINGS_PATHS } from "../../paths";
import type { RecurringFormOptions, RecurringRowView } from "../../recurring-view";
import type { SalaryAccountOption } from "../forms/options";
import { RecurringForm } from "../forms/recurring-form";
import { SalaryForm } from "../forms/salary-dialog";
import { ConfirmForm } from "../pending/confirm-form";
import { ActiveSwitch, DialogMenuItem, SkipButton } from "../row-controls";
import { useLinkedTrigger } from "../settings/open-from-link";
import { Lines, Ticker } from "../visuals";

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
  const edit = useDialog();
  const settle = useDialog();
  const editTrigger = useLinkedTrigger(edit, openFromLink, SAVINGS_PATHS.recurring);
  const { due, draft } = row;
  const overdue = due?.status === "overdue";
  const settleLabel = due?.salary ? "入帳並分配" : "確認";
  // 報讀器與確認視窗用規則的名稱 定期定額沒取名時是代號加定期定額
  const name = row.title;
  const badge = row.paused === "rule" ? "已停用" : row.paused === "account" ? "帳戶已停用" : null;
  const next = recurringNext(row);
  // 停用的淡一點 開關與按鈕不跟著變淡 寬螢幕外層是 contents 所以淡化寫在每一格上
  const fade = row.paused ? "opacity-60" : "";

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
          <button {...settle.triggerProps} aria-label={`${settleLabel}：${name}`} className="btn-secondary btn-sm">
            {settleLabel}
          </button>
          {skipOnRow && <SkipButton name={name} ruleId={row.id} period={due.period} />}
        </div>
      )}
      <span className="col-start-3 row-start-1 sm:col-start-4 lg:col-start-7">
        <ActiveSwitch action={setRecurringActiveAction} id={row.id} active={draft.active} name={name} pausedHint="停用後不會再記帳或提醒，已經記好的紀錄會留著" />
      </span>
      <span className="col-start-4 row-start-1 sm:col-start-5 lg:col-start-8">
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
      {children && <div className={`col-[1/-1] sm:col-[2/-1] lg:row-start-2 ${due ? "row-start-3" : "row-start-2"}`}>{children}</div>}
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
