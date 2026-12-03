"use client";

import type { ReactNode } from "react";
import { Dialog, type useDialog } from "@/core/ui/dialog";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { CardHeader } from "@/core/ui/page-header";
import type { useLinkedTrigger } from "../settings/open-from-link";

type RecurringSectionProps = {
  id: string;
  title: string;
  /** 標題旁 i 圓圈裡的一句話 例如到期自動記帳 每一列就不用再寫 */
  tip?: string;
  /** 標題列右邊的合計 */
  summary?: ReactNode;
  /** 新增前面多的按鈕 例如薪水的修改分配 */
  actions?: ReactNode;
  /** 新增的視窗 標題列的新增要用 addTrigger 不能新增時不給 */
  add: ReturnType<typeof useDialog>;
  addTrigger?: ReturnType<typeof useLinkedTrigger>;
  /** 新增鈕給報讀器的名稱 例如新增薪水 畫面上只寫新增 */
  addLabel: string;
  addTitle: string;
  addForm: ReactNode;
  /** 還沒有任何一條時的說明 有的話不給 */
  empty?: ReactNode;
  children: ReactNode;
};

/**
 * 站長選的分區清單 一區一張卡 新增在標題列右邊 不再用虛線的大格子
 * 外框一直都在 刪除或略過後那一列的按鈕不見時焦點落在這裡
 */
export function RecurringSection({ id, title, tip, summary, actions, add, addTrigger, addLabel, addTitle, addForm, empty, children }: RecurringSectionProps) {
  return (
    <section aria-labelledby={id} {...FOCUS_FRAME} className="card min-w-0 p-0">
      <div className="card-row border-b border-line">
        <CardHeader
          id={id}
          actions={
            <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              {summary}
              {(actions || addTrigger) && (
                <div className="button-row">
                  {actions}
                  {addTrigger && (
                    <button {...addTrigger} aria-label={addLabel} className="btn-secondary btn-sm">
                      <Icon name="plus" className="size-4" />
                      新增
                    </button>
                  )}
                </div>
              )}
            </div>
          }
        >
          {tip ? (
            <span className="inline-flex items-center gap-1">
              {title}
              <InfoTip label={`${title}怎麼記帳`}>{tip}</InfoTip>
            </span>
          ) : (
            title
          )}
        </CardHeader>
      </div>
      <Dialog {...add.dialogProps} title={addTitle}>
        {addForm}
      </Dialog>
      {empty ? <div className="card-row py-5">{empty}</div> : <ul className="divide-y divide-line">{children}</ul>}
    </section>
  );
}
