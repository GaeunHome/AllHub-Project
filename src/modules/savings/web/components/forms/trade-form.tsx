"use client";

import { InfoTip } from "@/core/ui/info-tip";
import { useDialogForm } from "@/core/ui/dialog";
import { FormButtons } from "@/core/ui/form-buttons";
import { FormFeedback } from "@/core/ui/form-message";
import { updateTransactionAction } from "../../actions-records";
import { NoteField, TradeDateFields } from "./fields";

/** recurring 是定期定額確認來的 */
type TradeRecord = { id: number; accountId: number; counterAccountId: number | null; amount: number; date: string; settleDate: string | null; shares: number | null; note: string | null; recurring?: boolean };

type TradeFormProps = {
  record: TradeRecord;
  today: string;
  onDone: (message: string | undefined) => void;
  onCancel: () => void;
};

/** 定期定額的買進 規則刪掉後看存的扣款日早於成交日 跟伺服器同一個條件 */
function isPrepaid(record: TradeRecord): boolean {
  return (record.shares ?? 0) > 0 && (record.recurring === true || (record.settleDate !== null && record.settleDate < record.date));
}

/**
 * 買賣紀錄只能改日期 交割日與備註 金額與股數跟持股連在一起 要改請刪除後重記
 * 其他欄位原樣送回 伺服器確認沒有改動
 */
export function TradeForm({ record, today, onDone, onCancel }: TradeFormProps) {
  const { state, pending, formProps } = useDialogForm(updateTransactionAction, onDone);

  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="id" value={record.id} />
      <input type="hidden" name="kind" value="transfer" />
      <input type="hidden" name="accountId" value={record.accountId} />
      <input type="hidden" name="counterAccountId" value={record.counterAccountId ?? ""} />
      <input type="hidden" name="categoryId" value="" />
      <input type="hidden" name="amount" value={record.amount} />
      <TradeDateFields side={(record.shares ?? 0) < 0 ? "sell" : "buy"} defaultDate={record.date} defaultSettle={record.settleDate} prepay={isPrepaid(record)} today={today} autoFocus />
      <NoteField defaultValue={record.note} />
      <p className="flex items-center gap-1 text-sm font-medium text-ink">
        金額與股數不能在這裡改
        <InfoTip label="金額與股數不能在這裡改的原因">要改請刪除後重記</InfoTip>
      </p>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="儲存" pendingLabel="儲存中…" />
    </form>
  );
}
