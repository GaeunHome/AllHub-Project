"use client";

import Link from "next/link";
import { useState } from "react";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { DRAG_SCROLL } from "@/core/ui/drag-scroll";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { Icon, type UiIconName } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { MoreMenu } from "@/core/ui/more-menu";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import { choosableAccounts } from "../../form-math";
import { SAVINGS_PATHS, type RecurringPreset } from "../../paths";
import type { MonthlyTotals, RecurringFilter, RecurringFormOptions, RecurringGroup, RecurringPageView, RecurringRowView, SalaryView } from "../../recurring-view";
import { RecurringForm } from "../forms/recurring-form";
import { Illustration } from "../illustration";
import { DialogMenuItem } from "../row-controls";
import { useLinkedTrigger } from "../settings/open-from-link";
import { RecurringTableRow } from "./recurring-table-row";
import { SalaryAllocation } from "./salary-allocation";

const GROUPS: readonly RecurringGroup[] = ["salary", "regular-buy", "subscription", "other"];
/** 分頁 也是全部時名稱下面寫的種類 */
const GROUP_LABELS: Record<RecurringGroup, string> = { salary: "薪水", "regular-buy": "定期定額", subscription: "訂閱", other: "其他" };
const FILTERS: readonly RecurringFilter[] = ["all", ...GROUPS];
const FILTER_LABELS: Record<RecurringFilter, string> = { all: "全部", ...GROUP_LABELS };

/** 全部時的新增選單 選了一種時新增鈕寫新增什麼 與打開的視窗標題 */
const ADD: Record<RecurringGroup, { icon: UiIconName; menu: string; title: string }> = {
  salary: { icon: "banknote", menu: "薪水", title: "設定薪水" },
  "regular-buy": { icon: "chart-line", menu: "定期定額", title: "新增定期定額" },
  subscription: { icon: "repeat", menu: "訂閱", title: "新增訂閱" },
  other: { icon: "receipt", menu: "其他固定收支", title: "新增固定收支" },
};

type TableView = Pick<RecurringPageView, "salaries" | "regularBuys" | "subscriptions" | "others" | "totals" | "form" | "salaryAccounts" | "allocationAccounts">;

type TableRow = { group: RecurringGroup; row: RecurringRowView; title: string; symbol?: string | null; salary?: SalaryView };

type RecurringTableProps = {
  view: TableView;
  /** 網址的 add 先篩好那一種 新增鈕才在畫面上 */
  initialFilter: RecurringFilter;
  /** 網址的 add 打開一次那一種的新增 */
  openAdd: RecurringPreset | null;
  /** 網址的 edit 是其中一條時打開它的修改 */
  openEditId: number | null;
};

/** 照薪水 定期定額 訂閱 其他排 每一種裡面伺服器已經照下一期排好 */
function tableRows(view: TableView): TableRow[] {
  return [
    ...view.salaries.map((item): TableRow => ({ group: "salary", row: item, title: item.title, salary: item })),
    ...view.regularBuys.map((item): TableRow => ({ group: "regular-buy", row: item, title: item.draft.name ?? item.holdingName ?? item.title, symbol: item.symbol })),
    ...view.subscriptions.map((item): TableRow => ({ group: "subscription", row: item, title: item.title })),
    ...view.others.map((item): TableRow => ({ group: "other", row: item, title: item.title })),
  ];
}

/** 跟各表單一樣 薪水不能入帳到信用卡與有持股的投資帳戶 定期定額要有持股與銀行帳戶 */
function addable(form: RecurringFormOptions): Record<RecurringGroup, boolean> {
  const accounts = choosableAccounts(form.accounts);
  return {
    salary: accounts.some((account) => account.kind !== "credit" && !account.withHoldings),
    "regular-buy": choosableAccounts(form.holdings).length > 0 && form.accounts.some((account) => account.active && account.kind === "deposit"),
    subscription: accounts.length > 0,
    other: accounts.length > 0,
  };
}

/** 不能新增的不打開 畫面上的說明會寫先新增什麼 */
function useAdd(group: RecurringGroup, openAdd: RecurringPreset | null, canAdd: boolean) {
  const dialog = useDialog();
  const trigger = useLinkedTrigger(dialog, openAdd === group && canAdd, SAVINGS_PATHS.recurring);
  return { dialog, trigger };
}

/**
 * 站長選的樣稿 B 全部固定收支放在同一張表 上面的分頁只是篩選
 * 最下面的每月合計與新增都跟著篩選 外框一直都在 列不見時焦點落在這裡
 */
export function RecurringTable({ view, initialFilter, openAdd, openEditId }: RecurringTableProps) {
  const [filter, setFilter] = useState(initialFilter);
  const can = addable(view.form);
  const adds = {
    salary: useAdd("salary", openAdd, can.salary),
    "regular-buy": useAdd("regular-buy", openAdd, can["regular-buy"]),
    subscription: useAdd("subscription", openAdd, can.subscription),
    other: useAdd("other", openAdd, can.other),
  };
  const rows = tableRows(view);
  const shown = filter === "all" ? rows : rows.filter((item) => item.group === filter);
  const counts = Object.fromEntries(FILTERS.map((id) => [id, id === "all" ? rows.length : rows.filter((item) => item.group === id).length])) as Record<RecurringFilter, number>;

  return (
    <section aria-labelledby="fin-recurring-table" {...FOCUS_FRAME} className="card min-w-0 overflow-hidden p-0">
      <h2 id="fin-recurring-table" className="sr-only">
        固定收支
      </h2>
      {/* 手機上分頁縮短可以滑 i 與新增留在同一行 */}
      <div className="card-row flex items-center gap-2 border-b border-line py-3 sm:gap-3">
        <FilterTabs filter={filter} counts={counts} onChange={setFilter} />
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <InfoTip label="固定收支怎麼記帳">薪水與定期定額到期按確認才記 其他的到了那天自動記一筆 訂閱續訂前 3 天提醒你</InfoTip>
          {filter === "all" ? (
            <AddMenu choices={GROUPS.filter((group) => can[group])} adds={adds} />
          ) : (
            can[filter] && (
              <button {...adds[filter].trigger} className="btn-secondary btn-sm">
                <Icon name="plus" className="size-4" />
                {/* 手機上只寫新增 報讀器照樣念新增哪一種 包一層才不會被按鈕的 gap 隔開 */}
                <span>
                  新增<span className="max-sm:sr-only">{ADD[filter].menu}</span>
                </span>
              </button>
            )
          )}
        </div>
      </div>
      {GROUPS.map((group) => (
        <Dialog key={group} {...adds[group].dialog.dialogProps} title={ADD[group].title}>
          <RecurringForm
            preset={group}
            accounts={choosableAccounts(view.form.accounts)}
            categories={view.form.categories}
            holdings={group === "regular-buy" ? choosableAccounts(view.form.holdings) : []}
            today={view.form.today}
            onDone={adds[group].dialog.done}
            onCancel={adds[group].dialog.close}
          />
        </Dialog>
      ))}
      {shown.length === 0 ? (
        <div className="card-row py-5">
          <EmptyText filter={filter} can={can} hasHoldings={choosableAccounts(view.form.holdings).length > 0} />
        </div>
      ) : (
        <>
          {/* 表頭只給眼睛看 每一格的內容自己說得清楚 */}
          <div aria-hidden className="fin-rec-head card-row">
            <span />
            <span>名稱與種類</span>
            <span>帳戶</span>
            <span>週期與下一期</span>
            <span className="text-right">金額</span>
          </div>
          <ul className="divide-y divide-line">
            {shown.map((item) => (
              <RecurringTableRow
                key={item.row.id}
                row={item.row}
                group={item.group}
                title={item.title}
                symbol={item.symbol}
                kindLabel={filter === "all" && item.title !== GROUP_LABELS[item.group] ? GROUP_LABELS[item.group] : null}
                form={view.form}
                salaryAccounts={view.salaryAccounts}
                openFromLink={item.row.id === openEditId}
              >
                {item.salary && <SalaryAllocation salary={item.salary} accounts={view.allocationAccounts} />}
              </RecurringTableRow>
            ))}
          </ul>
          <MonthlyFooter totals={view.totals[filter]} />
        </>
      )}
    </section>
  );
}

/** 手機放不下時橫向滑 跟理財的分頁一樣 */
function FilterTabs({ filter, counts, onChange }: { filter: RecurringFilter; counts: Record<RecurringFilter, number>; onChange: (filter: RecurringFilter) => void }) {
  return (
    <div role="group" aria-label="篩選種類" {...DRAG_SCROLL} className="nav-scroll no-scrollbar -m-1 min-w-0 flex-1 overflow-x-auto p-1">
      <ul className="segmented flex w-max">
        {FILTERS.map((id) => (
          <li key={id} className="flex shrink-0">
            <button type="button" aria-pressed={id === filter} onClick={() => onChange(id)} className="segmented-option gap-1.5 whitespace-nowrap">
              {FILTER_LABELS[id]}
              <span className="text-xs fin-num tabular-nums">{counts[id]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type AddTrigger = ReturnType<typeof useAdd>["trigger"];

/** 全部時先選新增哪一種 視窗放在選單外面 選單收起時才不會跟著卸載 */
function AddMenu({ choices, adds }: { choices: RecurringGroup[]; adds: Record<RecurringGroup, { trigger: AddTrigger }> }) {
  if (choices.length === 0) return null;
  return (
    <MoreMenu
      label="新增固定收支"
      triggerClassName="btn-secondary btn-sm"
      trigger={
        <>
          <Icon name="plus" className="size-4" />
          新增
          <Icon name="chevron-down" className="size-4" />
        </>
      }
    >
      {choices.map((group) => (
        <DialogMenuItem key={group} trigger={adds[group].trigger} icon={ADD[group].icon} label={ADD[group].menu} />
      ))}
    </MoreMenu>
  );
}

/** 停用的不算 是 0 的不寫 都沒有時寫 $0 */
function MonthlyFooter({ totals }: { totals: MonthlyTotals }) {
  const parts = [
    { label: "收入", amount: totals.income, text: formatSignedTwd(totals.income), tone: "fin-up" },
    { label: "支出", amount: totals.expense, text: formatTwd(totals.expense), tone: "text-ink" },
    { label: "定期定額", amount: totals.regularBuy, text: formatTwd(totals.regularBuy), tone: "text-ink" },
  ].filter((part) => part.amount > 0);

  return (
    <div className="card-row flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t border-line bg-surface-muted py-3 text-sm lg:justify-end">
      <span className="font-semibold text-ink">每月合計</span>
      {parts.length === 0 ? (
        <span className="font-semibold text-ink fin-num tabular-nums">{formatTwd(0)}</span>
      ) : (
        <dl className="flex flex-wrap gap-x-5 gap-y-1">
          {parts.map((part) => (
            <div key={part.label} className="flex items-baseline gap-1.5">
              <dt className="text-ink">{part.label}</dt>
              <dd className={`font-semibold fin-num tabular-nums ${part.tone}`}>{part.text}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** 這一種還沒有任何一條 能新增時說明新增後會怎樣 不能時說明先新增什麼 */
function EmptyText({ filter, can, hasHoldings }: { filter: RecurringFilter; can: Record<RecurringGroup, boolean>; hasHoldings: boolean }) {
  switch (filter) {
    case "all":
      return (
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <Illustration name="no-recurring" className="w-32" />
          <p className="text-ink">
            {GROUPS.some((group) => can[group]) ? "還沒有固定收支。薪水、定期定額、訂閱與房租這類每個月都有的，按「新增」設定後，到期會提醒你或自動記一筆。" : "先新增帳戶，才能設定薪水與每月固定的收支。"}
          </p>
        </div>
      );
    case "salary":
      return <p className="text-ink">{can.salary ? "還沒有薪水。設定發薪日與入帳帳戶後，每個月到了會提醒你入帳，並照設定分配到各帳戶。" : "先新增銀行帳戶，才能設定薪水入帳到哪裡。"}</p>;
    case "regular-buy":
      if (can["regular-buy"]) return <p className="text-ink">還沒有定期定額。按「新增定期定額」設定每個月自動買進的那一檔，到期時在這裡確認股數。</p>;
      if (!hasHoldings) {
        return (
          <p className="text-ink">
            先新增持股，才能設定定期定額。
            <Link href={SAVINGS_PATHS.investments} className="link">
              到投資新增持股
            </Link>
          </p>
        );
      }
      return <p className="text-ink">要有銀行帳戶才能扣款，請先到帳戶新增。</p>;
    case "subscription":
      return <p className="text-ink">{can.subscription ? "還沒有訂閱。Netflix、Spotify 這類按「新增訂閱」設定，續訂前 3 天會提醒你。" : "先新增帳戶，才能設定訂閱。"}</p>;
    case "other":
      return <p className="text-ink">{can.other ? "還沒有其他固定收支。房租、電費這類每個月都有的，按「新增其他固定收支」設定後，到了那天會自動記一筆。" : "先新增帳戶，才能設定固定收支。"}</p>;
  }
}
