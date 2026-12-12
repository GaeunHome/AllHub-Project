"use client";

import type { ReactNode } from "react";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { Icon } from "@/core/ui/icon";
import { formatTwd } from "../../../lib/money";
import type { AllocationAccount, AllocationLineView, SalaryView } from "../../recurring-view";
import { AllocationForm } from "./allocation-form";

/** 薪水那一列下面 一排小格寫各帳戶分多少 旁邊是修改分配 */
export function SalaryAllocation({ salary, accounts }: { salary: SalaryView; accounts: AllocationAccount[] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <AllocationSplit item={salary} />
      </div>
      <EditAllocation salary={salary} accounts={accounts} />
    </div>
  );
}

/**
 * 分配是各帳戶的每月規劃 不是跟著哪一條薪水 一次改全部
 * 這一條的入帳帳戶不列 剩下的留在那裡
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

/** 一個帳戶一格 排成一排 放不下才換行 最後是留在入帳帳戶的 */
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
              {note && <span className="text-xs font-normal text-ink-soft">{note}</span>}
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

/** 照樣稿 帳戶在上 金額在下 一格才窄 手機上也排得下一排 */
function Split({ label, danger = false, children }: { label: string; danger?: boolean; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg bg-surface-muted px-2.5 py-1">
      <dt className="text-xs text-ink-soft">{label}</dt>
      <dd className={`flex flex-col text-sm font-semibold fin-num tabular-nums ${danger ? "text-danger" : "text-ink"}`}>{children}</dd>
    </div>
  );
}
