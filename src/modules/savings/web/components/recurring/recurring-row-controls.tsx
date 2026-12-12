"use client";

import { DeleteMenuItem } from "@/core/ui/delete-menu-item";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { MoreMenu } from "@/core/ui/more-menu";
import { deleteRecurringAction, setRecurringActiveAction } from "../../actions-recurring";
import { choosableAccounts } from "../../form-math";
import { SAVINGS_PATHS } from "../../paths";
import type { RecurringFormOptions, RecurringRowView } from "../../recurring-view";
import type { SalaryAccountOption } from "../forms/options";
import { RecurringForm } from "../forms/recurring-form";
import { SalaryForm } from "../forms/salary-dialog";
import { ConfirmForm } from "../pending/confirm-form";
import { ActiveSwitch, DialogMenuItem, SkipButton } from "../row-controls";
import { useLinkedTrigger } from "../settings/open-from-link";

type RecurringRowOptions = {
  /** 從別頁的修改連過來 打開一次修改的視窗 */
  openFromLink: boolean;
  /** 到期時略過放在列上 不然收在 ⋮ */
  skipOnRow: boolean;
};

/**
 * 每月固定的總表與投資頁的定期定額共用 修改 確認 略過 開關與刪除兩邊一樣
 * 列只管自己的排版 這裡的元件放進列裡對應的位置
 */
export function useRecurringRow(row: RecurringRowView, { openFromLink, skipOnRow }: RecurringRowOptions) {
  const edit = useDialog();
  const settle = useDialog();
  const editTrigger = useLinkedTrigger(edit, openFromLink, SAVINGS_PATHS.recurring);

  return {
    row,
    edit,
    settle,
    /** 展開在名稱上 點名稱修改 */
    editTrigger,
    skipOnRow,
    // 報讀器與確認視窗用規則的名稱 定期定額沒取名時是代號加定期定額
    name: row.title,
    settleLabel: row.due?.salary ? "入帳並分配" : "確認",
    badge: row.paused === "rule" ? "已停用" : row.paused === "account" ? "帳戶已停用" : null,
    // 停用的淡一點 開關與按鈕不跟著變淡 寬螢幕有些外層是 contents 所以淡化寫在每一格上
    fade: row.paused ? "opacity-60" : "",
  };
}

type RecurringRowControls = ReturnType<typeof useRecurringRow>;

/** 到期時列上的確認或入帳並分配 訂閱與其他的略過也在這裡 */
export function RecurringDueButtons({ controls, className }: { controls: RecurringRowControls; className: string }) {
  const { row, settle, settleLabel, name, skipOnRow } = controls;
  if (!row.due) return null;
  return (
    <>
      <button {...settle.triggerProps} aria-label={`${settleLabel}：${name}`} className={className}>
        {settleLabel}
      </button>
      {skipOnRow && <SkipButton name={name} ruleId={row.id} period={row.due.period} />}
    </>
  );
}

export function RecurringSwitch({ controls }: { controls: RecurringRowControls }) {
  const { row, name } = controls;
  return <ActiveSwitch action={setRecurringActiveAction} id={row.id} active={row.draft.active} name={name} pausedHint="停用後不會再記帳或提醒，已經記好的紀錄會留著" />;
}

/** 刪除的確認訊息寫上金額 跟列上寫的一樣 */
export function RecurringMenu({ controls, amountText }: { controls: RecurringRowControls; amountText: string }) {
  const { row, edit, name, skipOnRow } = controls;
  return (
    <MoreMenu label={`「${name}」的選項`}>
      <DialogMenuItem trigger={edit.triggerProps} icon="pencil" label="修改" />
      {row.due && !skipOnRow && <SkipButton name={name} ruleId={row.id} period={row.due.period} inMenu />}
      <DeleteMenuItem
        action={deleteRecurringAction}
        fields={{ id: row.id }}
        confirmMessage={`確定刪除「${name} ${amountText}」？已經記好的紀錄會留著。`}
        label="刪除"
        deletedMessage={`已刪除「${name}」`}
      />
    </MoreMenu>
  );
}

export function RecurringEditDialog({ controls, form }: { controls: RecurringRowControls; form: RecurringFormOptions }) {
  const { row, edit, name } = controls;
  const { draft } = row;
  return (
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
  );
}

type SettleDialogProps = {
  controls: RecurringRowControls;
  form: RecurringFormOptions;
  /** 薪水入帳並分配要的帳戶 */
  salaryAccounts: SalaryAccountOption[];
};

/** 到期時才有 薪水是發薪分配 定期定額與其他是確認這一期 */
export function RecurringSettleDialog({ controls, form, salaryAccounts }: SettleDialogProps) {
  const { row, settle, settleLabel, name } = controls;
  const { due } = row;
  if (!due) return null;
  return (
    <Dialog {...settle.dialogProps} title={`${settleLabel}：${name}`} size={due.salary ? "lg" : "md"}>
      {due.confirm && <ConfirmForm draft={due.confirm} today={form.today} onDone={settle.done} onCancel={settle.close} />}
      {due.salary && <SalaryForm accounts={salaryAccounts} categories={form.categories} today={form.today} prefill={due.salary} onDone={settle.done} onCancel={settle.close} />}
    </Dialog>
  );
}
