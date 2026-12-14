"use client";

import { InfoTip } from "@/core/ui/info-tip";
import { useDialogForm } from "@/core/ui/dialog";
import { FormButtons } from "@/core/ui/form-buttons";
import { FormFeedback } from "@/core/ui/form-message";
import { addDays } from "../../../lib/dates";
import { MAX_SETTLE_DAYS, settleDateOf } from "../../../lib/holding-fields";
import { updateTransactionAction } from "../../actions-records";
import { NoteField } from "./fields";

type RefundRecord = { id: number; accountId: number; counterAccountId: number | null; amount: number; date: string; settleDate: string | null; note: string | null };

type RefundFormProps = {
  record: RefundRecord;
  onDone: (message: string | undefined) => void;
  onCancel: () => void;
};

/**
 * 定期定額多扣的退款 金額照成交金額算 只能改退款日與備註
 * 其他欄位原樣送回 伺服器確認沒有改動
 */
export function RefundForm({ record, onDone, onCancel }: RefundFormProps) {
  const { state, pending, formProps } = useDialogForm(updateTransactionAction, onDone);

  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="id" value={record.id} />
      <input type="hidden" name="kind" value="transfer" />
      <input type="hidden" name="accountId" value={record.accountId} />
      <input type="hidden" name="counterAccountId" value={record.counterAccountId ?? ""} />
      <input type="hidden" name="categoryId" value="" />
      <input type="hidden" name="amount" value={record.amount} />
      <input type="hidden" name="date" value={record.date} />
      <label className="field">
        <span className="field-label">退款日</span>
        <input
          type="date"
          name="settleDate"
          required
          defaultValue={record.settleDate ?? settleDateOf(record.date)}
          min={record.date}
          max={addDays(record.date, MAX_SETTLE_DAYS)}
          data-autofocus
          className="input"
        />
      </label>
      <NoteField defaultValue={record.note} placeholder="例如：券商晚一天退" />
      <p className="flex items-center gap-1 text-sm font-medium text-ink">
        金額不能在這裡改
        <InfoTip label="金額不能在這裡改的原因">退款是扣款減成交金額，要改請刪掉那筆買進重新確認</InfoTip>
      </p>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="儲存" pendingLabel="儲存中…" />
    </form>
  );
}
