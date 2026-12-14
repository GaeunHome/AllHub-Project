import type { UiIconName } from "@/core/ui/icon";
import { tradeNote } from "../lib/holdings";
import { TRANSACTION_KIND_LABELS, categoryIconOf, type AccountKind, type TransactionKind } from "../lib/kinds";
import { formatNumber, formatSignedTwd, formatTwd } from "../lib/money";

/** 沒有分類的收支 選單 篩選與列的說明共用這個名稱 */
export const UNCATEGORIZED_LABEL = "未分類";

type EntryNames = { kind: TransactionKind; accountName: string; counterAccountName: string | null; categoryName: string | null; note: string | null };

/**
 * 收支沒有分類時用備註當名稱 一排未分類認不出是哪一筆
 * accountKind 是這筆紀錄的帳戶類型
 */
export function entryTitle(entry: EntryNames, accountKind?: AccountKind): string {
  if (entry.kind === "transfer") return `${entry.accountName} → ${entry.counterAccountName ?? "已刪除的帳戶"}`;
  // 信用卡的調整是未繳的增減 金額也照未繳的方向寫
  if (entry.kind === "adjust") return accountKind === "credit" ? "調整未繳" : TRANSACTION_KIND_LABELS.adjust;
  return entry.categoryName ?? entry.note ?? UNCATEGORIZED_LABEL;
}

/**
 * 買賣持股的紀錄 shares 買進是正的 賣出是負的 持股刪掉後沒有代號
 * refundOfId 是定期定額多扣的退款連到的那筆買進
 */
type TradeNames = { shares: number | null; holdingSymbol: string | null; refundOfId?: number | null };

export function isTrade(record: TradeNames & { kind: TransactionKind }): boolean {
  return record.kind === "transfer" && record.shares !== null && record.shares !== 0;
}

export function isRefund(record: Pick<TradeNames, "refundOfId">): boolean {
  return record.refundOfId !== undefined && record.refundOfId !== null;
}

export const REFUND_TITLE = "定期定額退款";

function refundTitle({ holdingSymbol }: TradeNames): string {
  return holdingSymbol ? `${REFUND_TITLE} ${holdingSymbol}` : REFUND_TITLE;
}

function tradeTitle({ shares, holdingSymbol }: TradeNames): string {
  const count = formatNumber(Math.abs(shares ?? 0));
  return `${(shares ?? 0) > 0 ? "買進" : "賣出"}${holdingSymbol ? ` ${holdingSymbol}` : ""} ${count} 股`;
}

// 比對時去掉空白與千分位 預設備註寫法稍有不同也認得出來
const compact = (text: string) => text.replace(/[\s,]/g, "");

/** 沒改過的預設備註就是名稱那一句 不再寫一次 */
function isDefaultTradeNote(record: TradeNames & { note: string | null }): boolean {
  if (record.note === null || record.shares === null) return false;
  return compact(record.note) === compact(tradeNote(record.shares > 0 ? "buy" : "sell", record.holdingSymbol ?? "", Math.abs(record.shares)));
}

/** 紀錄頁一列前面的圖示 收支用分類選的 轉帳 調整 買賣各有固定的圖示 */
export function recordIcon(record: TradeNames & { kind: TransactionKind; categoryIcon: string | null }): UiIconName {
  if (isTrade(record)) return "chart-line";
  if (record.kind === "transfer") return "arrow-left-right";
  if (record.kind === "adjust") return "scale";
  return categoryIconOf(record.categoryIcon, record.kind);
}

/** 紀錄頁一列的名稱 買賣持股寫買進幾股 */
export function recordTitle(record: EntryNames & TradeNames, accountKind?: AccountKind): string {
  if (isRefund(record)) return refundTitle(record);
  return isTrade(record) ? tradeTitle(record) : entryTitle(record, accountKind);
}

type RecordNames = EntryNames & TradeNames & { recurring: boolean; recurringName: string | null };

/** 帳戶欄的字 轉帳與買賣分成兩段 放不下時箭頭後的帳戶整段換到下一行 */
export function accountParts(record: Pick<EntryNames, "kind" | "accountName" | "counterAccountName">): readonly [string] | readonly [string, string] {
  return record.kind === "transfer" ? [record.accountName, `→ ${record.counterAccountName ?? "已刪除的帳戶"}`] : [record.accountName];
}

/** 紀錄頁表格的三欄 note 是名稱後面淡一點的字 金額另外算 */
export type RecordCells = { category: string; name: string; note: string | null; account: string };

/** 分類欄 收支寫分類 其他寫是哪一種紀錄 */
function categoryCell(record: EntryNames & TradeNames, accountKind?: AccountKind): string {
  if (isTrade(record)) return (record.shares ?? 0) > 0 ? "買進" : "賣出";
  if (isRefund(record)) return "退款";
  if (record.kind === "transfer") return TRANSACTION_KIND_LABELS.transfer;
  if (record.kind === "adjust") return entryTitle(record, accountKind);
  return record.categoryName ?? UNCATEGORIZED_LABEL;
}

/**
 * 名稱是自己寫的備註 沒有時用規則的名稱或分類 名稱那一格才不會空著
 * 固定收支記的在後面寫規則的名稱 跟名稱或分類重複 或規則沒有名稱時寫固定收支
 */
export function recordCells(record: RecordNames, accountKind?: AccountKind): RecordCells {
  const trade = isTrade(record);
  const category = categoryCell(record, accountKind);
  const account = accountParts(record).join(" ");
  // 退款的名稱固定 自己寫的備註放後面
  if (isRefund(record)) return { category, name: refundTitle(record), note: record.note || null, account };
  const ownNote = (trade ? !isDefaultTradeNote(record) && record.note : record.note) || null;
  const name = trade ? tradeTitle(record) : (ownNote ?? (record.recurring ? record.recurringName : null) ?? category);
  // 買賣的名稱是股數 自己寫的備註才放後面
  const extra = trade ? ownNote : null;
  if (!record.recurring) return { category, name, note: extra, account };
  const rule = record.recurringName;
  const label = rule === null || rule === name || rule === category ? "固定收支" : rule;
  return { category, name, note: extra ? `${extra}（${label}）` : label, account };
}

/**
 * 紀錄頁的金額 收入帶加號 支出帶減號 轉帳只是搬錢不帶符號
 * 信用卡的調整照未繳的方向寫 餘額多 480 就是未繳少 480
 */
export function signedAmount(kind: TransactionKind, amount: number, accountKind?: AccountKind): string {
  switch (kind) {
    case "income":
      return formatSignedTwd(amount);
    case "expense":
      return formatSignedTwd(-amount);
    case "transfer":
      return formatTwd(amount);
    case "adjust":
      return formatSignedTwd(accountKind === "credit" ? 0 - amount : amount);
  }
}
