"use client";

import type { ReactNode } from "react";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { Icon } from "@/core/ui/icon";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import { choosableAccounts } from "../../form-math";
import { SAVINGS_PATHS } from "../../paths";
import type { AllocationAccount, AllocationLineView, RecurringFormOptions, SalaryView } from "../../recurring-view";
import type { SalaryAccountOption } from "../forms/options";
import { RecurringForm } from "../forms/recurring-form";
import { Illustration } from "../illustration";
import { useLinkedTrigger } from "../settings/open-from-link";
import { IconTile } from "../visuals";
import { AllocationForm } from "./allocation-form";
import { RecurringRow } from "./recurring-row";
import { RecurringSection } from "./recurring-section";

type SalarySectionProps = {
  items: SalaryView[];
  form: RecurringFormOptions;
  salaryAccounts: SalaryAccountOption[];
  allocationAccounts: AllocationAccount[];
  openAdd?: boolean;
  openEditId?: number | null;
};

/** 每條薪水下面寫入帳後各帳戶分多少 修改分配在標題列 到期時入帳並分配在列上 */
export function SalarySection({ items, form, salaryAccounts, allocationAccounts, openAdd = false, openEditId = null }: SalarySectionProps) {
  const add = useDialog();
  const accounts = choosableAccounts(form.accounts);
  // 跟表單一樣 薪水不能入帳到信用卡與有持股的投資帳戶
  const canAdd = accounts.some((account) => account.kind !== "credit" && !account.withHoldings);
  // 沒有能入帳的帳戶時不打開 畫面上說明先新增銀行帳戶
  const addTrigger = useLinkedTrigger(add, openAdd && canAdd, SAVINGS_PATHS.recurring);

  return (
    <RecurringSection
      id="savings-salary"
      title="薪水"
      actions={items.length > 0 && <EditAllocation salary={items[0]} accounts={allocationAccounts} />}
      add={add}
      addTrigger={items.length > 0 && canAdd ? addTrigger : undefined}
      addLabel="新增薪水"
      addTitle="設定薪水"
      addForm={<RecurringForm preset="salary" accounts={accounts} categories={form.categories} holdings={[]} today={form.today} onDone={add.done} onCancel={add.close} />}
      empty={
        items.length === 0 ? (
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
            <Illustration name="no-recurring" className="w-32" />
            <div className="flex flex-col items-center gap-3 sm:items-start">
              <p className="text-ink">{canAdd ? "設定發薪日與入帳帳戶後，每個月到了會提醒你入帳，並照設定分配到各帳戶。" : "先新增銀行帳戶，才能設定薪水入帳到哪裡。"}</p>
              {canAdd && (
                <button {...addTrigger} className="btn-primary">
                  <Icon name="plus" className="size-4" />
                  設定薪水
                </button>
              )}
            </div>
          </div>
        ) : undefined
      }
    >
      {items.map((item) => (
        <RecurringRow
          key={item.id}
          row={item}
          leading={<IconTile name={item.icon} size="sm" />}
          title={item.title}
          schedule={[item.when]}
          amountText={formatSignedTwd(item.amount)}
          form={form}
          salaryAccounts={salaryAccounts}
          openFromLink={item.id === openEditId}
        >
          <AllocationSplit item={item} />
        </RecurringRow>
      ))}
    </RecurringSection>
  );
}

/**
 * 分配是各帳戶的每月規劃 不是跟著哪一條薪水 一次改全部
 * 有好幾條薪水時照第一條的入帳帳戶 那個帳戶不列
 */
function EditAllocation({ salary, accounts }: { salary: SalaryView; accounts: AllocationAccount[] }) {
  const edit = useDialog();
  return (
    <>
      <button {...edit.triggerProps} className="btn-secondary btn-sm">
        <Icon name="pencil" className="size-4" />
        修改分配
      </button>
      <Dialog {...edit.dialogProps} title="修改分配" size="lg">
        <AllocationForm accounts={accounts.filter((account) => account.id !== salary.draft.accountId)} receivingName={salary.receivingName} onDone={edit.done} onCancel={edit.close} />
      </Dialog>
    </>
  );
}

/** 照現在的餘額算 有目標的會少轉或不轉 */
function lineNote(line: AllocationLineView): string | null {
  if (line.target === null) return null;
  if (line.reason === "target-reached") return `已達目標 ${formatTwd(line.target)}，先不轉`;
  if (line.reason === "target-capped") return `離目標 ${formatTwd(line.target)} 只差這些`;
  return `存到 ${formatTwd(line.target)} 就停`;
}

/** 薪水那一列下面一排小格 一個帳戶一格 最後是留在入帳帳戶的 */
function AllocationSplit({ item }: { item: SalaryView }) {
  if (item.allocation.length === 0) return <p className="text-sm text-ink">還沒有設定分配：薪水會全部留在「{item.receivingName}」。</p>;
  const over = item.remainder < 0;
  return (
    <>
      <h3 className="sr-only">「{item.title}」入帳後怎麼分配</h3>
      <dl className="flex flex-wrap gap-2">
        {item.allocation.map((line) => {
          const note = lineNote(line);
          return (
            <Split key={line.accountId} label={line.name}>
              {note && <span className="font-normal text-ink-soft">{note}</span>}
              <span>{formatTwd(line.suggested)}</span>
            </Split>
          );
        })}
        <Split label={over ? "分出去的比預計的薪水多" : `留在${item.receivingName}`} danger={over}>
          {formatTwd(Math.abs(item.remainder))}
        </Split>
      </dl>
    </>
  );
}

function Split({ label, danger = false, children }: { label: string; danger?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 rounded-lg bg-surface-muted px-2.5 py-1 text-sm">
      <dt className="text-ink">{label}</dt>
      <dd className={`flex flex-wrap items-baseline gap-x-1.5 font-semibold fin-num tabular-nums ${danger ? "text-danger" : "text-ink"}`}>{children}</dd>
    </div>
  );
}
