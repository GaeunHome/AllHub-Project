"use client";

import { useCallback, useRef, type MouseEvent } from "react";
import { DeleteMenuItem } from "@/core/ui/delete-menu-item";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { keepFocusInFrame } from "@/core/ui/focus-frame";
import { MoreMenu } from "@/core/ui/more-menu";
import { formatDay, formatSlashDay } from "../../../lib/dates";
import type { TransactionKind } from "../../../lib/kinds";
import { formatNumber } from "../../../lib/money";
import { deleteTransactionAction, updateTransactionAction } from "../../actions-records";
import { REFUND_TITLE, accountParts, isRefund, isTrade, recordCells, recordIcon, recordTitle, signedAmount, type RecordCells } from "../../entry-display";
import { choosableAccounts } from "../../form-math";
import type { RecordItem } from "../../record-filter";
import { BillRowForm } from "../forms/bill-row-form";
import { EntryForm } from "../forms/entry-form";
import type { AccountChoice, CategoryOption } from "../forms/options";
import { RefundForm } from "../forms/refund-form";
import { TradeForm } from "../forms/trade-form";
import { IconTile, Ticker } from "../visuals";

type RecordRowProps = {
  record: RecordItem;
  accounts: readonly AccountChoice[];
  categories: readonly CategoryOption[];
  today: string;
  /** 那一天的第一列才有 那天有幾筆 日期只寫一次 跨過這幾列 */
  dayRows?: number;
};

// 收入照漲的紅 支出照跌的綠 站長要的
const AMOUNT_TONE: Partial<Record<TransactionKind, string>> = { income: "fin-up", expense: "fin-down" };

// 點在按鈕 選單與視窗裡的照它們自己的 其他地方點一列就是修改
const OWN_CLICKS = "a, button, input, select, textarea, label, dialog, [popover]";

/** 刪掉後會連動的事寫在確認裡 沒有連動才是無法復原 */
function deleteConsequence(record: RecordItem, trade: boolean): string {
  const parts = [
    trade && (record.refunded ? "持股的股數和成本會跟著還原，多扣的退款會一起刪除" : "持股的股數和成本會跟著還原"),
    record.backToPending && "這一期會回到總覽的「這個月要做的事」",
    record.cardBillId !== null && "這張帳單會一起撤銷，總覽會再請你填這一期的帳單",
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join("，")}。` : "刪除後無法復原。";
}

const NOT_EDITABLE = { adjust: "更新餘額的調整不能修改；記錯了可以刪除，再更新一次餘額。", bill: "帳單差額不能修改；要改請重填這一期的帳單。" };

/**
 * 帳本表格的一列 點一列或名稱修改 刪除收在 ⋮ 調整只能刪除
 * 手機只留圖示 名稱與 ⋮ 金額寫在名稱右邊 日期 分類與帳戶寫在下面
 */
export function RecordRow({ record, accounts, categories, today, dayRows }: RecordRowProps) {
  const edit = useDialog();
  const titleButton = useRef<HTMLButtonElement | null>(null);
  // 名稱的按鈕要記下來給整列用 也照 triggerProps 不見時把焦點交給外框
  const attachTitle = useCallback((node: HTMLButtonElement | null) => {
    titleButton.current = node;
    const release = keepFocusInFrame(node);
    return () => {
      titleButton.current = null;
      release?.();
    };
  }, []);
  // 信用卡的調整照未繳的方向寫 要知道帳戶類型
  const accountKind = accounts.find((account) => account.id === record.accountId)?.kind;
  const title = recordTitle(record, accountKind);
  const amount = signedAmount(record.kind, record.amount, accountKind);
  const cells = recordCells(record, accountKind);
  const trade = isTrade(record);
  const refund = isRefund(record);
  // 調整只能刪除 不能修改
  const entryKind = record.kind === "adjust" ? null : record.kind;
  const editable = entryKind !== null;
  const name = <RecordName record={record} cells={cells} />;
  const tone = AMOUNT_TONE[record.kind] ?? "text-ink";

  // 先把焦點放到名稱的按鈕 視窗關掉後才回得來
  const openFromRow = (event: MouseEvent<HTMLTableRowElement>) => {
    if ((event.target as Element).closest(OWN_CLICKS)) return;
    titleButton.current?.focus({ preventScroll: true });
    titleButton.current?.click();
  };

  return (
    <tr onClick={editable ? openFromRow : undefined} className={editable ? "fin-record-editable" : undefined}>
      {dayRows !== undefined && (
        <th scope="rowgroup" rowSpan={dayRows} className="fin-records-date">
          <time dateTime={record.date} className="fin-num">
            {formatSlashDay(record.date)}
          </time>
          {record.date === today && <span className="block text-xs font-medium">今天</span>}
        </th>
      )}
      <td className="fin-records-category">
        <span className="flex min-w-0 items-center gap-2">
          <IconTile name={recordIcon(record)} size="xs" />
          <span className="hidden min-w-0 truncate md:block">{cells.category}</span>
        </span>
      </td>
      <th scope="row" className="fin-records-name">
        <span className="flex min-w-0 flex-col gap-0.5">
          {/* 手機沒有金額那一欄 寫在名稱右邊 下面那一行才放得下 */}
          <span className="flex min-w-0 items-baseline gap-3">
            <span className="min-w-0 flex-1">
              {editable ? (
                <button {...edit.triggerProps} ref={attachTitle} className="block w-full cursor-pointer text-left">
                  <span className="sr-only">修改：</span>
                  {name}
                </button>
              ) : (
                name
              )}
            </span>
            <span className={`shrink-0 font-semibold fin-num md:hidden ${tone}`}>{amount}</span>
          </span>
          {/* 手機沒有日期與帳戶那兩欄 寫在名稱下面 分類也要看得到 */}
          <span className="flex flex-wrap gap-x-2.5 text-sm text-ink-soft md:hidden">
            <span className="fin-num">{record.date === today ? "今天" : formatSlashDay(record.date)}</span>
            <span>{cells.category}</span>
            <span>
              <AccountText record={record} />
            </span>
          </span>
        </span>
      </th>
      <td className="fin-records-account">
        <AccountText record={record} />
      </td>
      <td className={`fin-records-amount fin-num ${tone}`}>{amount}</td>
      <td className="fin-records-menu">
        <MoreMenu label={`「${title}」${amount} 的選項`}>
          {!editable && <p className="px-3 py-1.5 text-sm text-ink">{record.cardBillId === null ? NOT_EDITABLE.adjust : NOT_EDITABLE.bill}</p>}
          <DeleteMenuItem
            action={deleteTransactionAction}
            fields={{ id: record.id }}
            confirmMessage={`確定刪除 ${formatDay(record.date)}的「${title} ${amount}」？${deleteConsequence(record, trade)}`}
            label="刪除這筆紀錄"
            deletedMessage={`已刪除：${title} ${amount}`}
          />
        </MoreMenu>
        {entryKind && (
          <Dialog {...edit.dialogProps} title={trade || refund ? `修改「${title}」` : "修改紀錄"}>
            {trade ? (
              <TradeForm record={record} today={today} onDone={edit.done} onCancel={edit.close} />
            ) : refund ? (
              <RefundForm record={record} onDone={edit.done} onCancel={edit.close} />
            ) : record.cardBillId !== null ? (
              <BillRowForm record={record} categories={categories} onDone={edit.done} onCancel={edit.close} />
            ) : (
              <EntryForm
                accounts={choosableAccounts(accounts, record.accountId, record.counterAccountId)}
                categories={categories}
                today={today}
                action={updateTransactionAction}
                entry={{ ...record, kind: entryKind }}
                onDone={edit.done}
                onCancel={edit.close}
              />
            )}
          </Dialog>
        )}
      </td>
    </tr>
  );
}

/** 名稱後面接淡一點的備註 寬螢幕一行放不下就截斷 手機最多兩行 */
function RecordName({ record, cells }: { record: RecordItem; cells: RecordCells }) {
  return (
    <span className="line-clamp-2 wrap-anywhere md:line-clamp-1">
      <span className="font-medium text-ink">{record.holdingSymbol ? <HoldingTitle record={record} symbol={record.holdingSymbol} fallback={cells.name} /> : cells.name}</span>
      {cells.note && <span className="ps-2.5 text-ink-soft">{cells.note}</span>}
    </span>
  );
}

/**
 * 轉帳的兩個帳戶各自一段 先在兩段之間換行 不用刪節號吃掉帳戶名
 * 一段比整格還寬時才在段裡換行
 */
function AccountText({ record }: { record: RecordItem }) {
  const [from, to] = accountParts(record);
  if (to === undefined) return from;
  return (
    <>
      <span className="inline-block max-w-full wrap-anywhere">{from}</span> <span className="inline-block max-w-full wrap-anywhere">{to}</span>
    </>
  );
}

/** 買賣與退款的名稱 代號用跟投資頁一樣的樣子 空白留給報讀器也隔開代號 */
function HoldingTitle({ record, symbol, fallback }: { record: RecordItem; symbol: string; fallback: string }) {
  const ticker = <Ticker symbol={symbol} />;
  if (isRefund(record)) {
    return (
      <>
        {REFUND_TITLE} {ticker}
      </>
    );
  }
  if (!isTrade(record)) return fallback;
  const shares = record.shares ?? 0;
  return (
    <>
      {shares > 0 ? "買進" : "賣出"} {ticker} <span className="whitespace-nowrap">{formatNumber(Math.abs(shares))} 股</span>
    </>
  );
}
