"use client";

import { useDialogForm } from "@/core/ui/dialog";
import { Fact, FactList } from "@/core/ui/fact-list";
import { FormButtons } from "@/core/ui/form-buttons";
import { FormFeedback } from "@/core/ui/form-message";
import type { DateKey } from "../../../lib/dates";
import { confirmOccurrenceAction } from "../../actions-recurring";
import type { ConfirmDraft } from "../../pending-view";
import { AmountField, DateField, NoteField } from "../forms/fields";
import { RegularBuyFields } from "./regular-buy-fields";

type ConfirmFormProps = { draft: ConfirmDraft; today: DateKey; onDone: (message: string | undefined) => void; onCancel: () => void };

/**
 * 確認這一期 金額與日期可以改 備註留空就用規則的預設
 * 定期定額照成交價估股數與成交金額 扣款先填約定的金額
 */
export function ConfirmForm({ draft, today, onDone, onCancel }: ConfirmFormProps) {
  const { state, pending, formProps } = useDialogForm(confirmOccurrenceAction, onDone);

  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="ruleId" value={draft.ruleId} />
      <input type="hidden" name="period" value={draft.period} />
      <FactList>
        {draft.where.map((fact) => (
          <Fact key={fact.label} label={fact.label}>
            {fact.value}
          </Fact>
        ))}
      </FactList>
      {draft.regularBuy ? (
        <RegularBuyFields buy={draft.regularBuy} amount={draft.amount} date={draft.date} today={today} />
      ) : (
        <>
          <AmountField name="amount" label="金額（元）" defaultValue={draft.amount} required autoFocus large />
          <DateField defaultValue={draft.date} today={today} />
        </>
      )}
      <NoteField placeholder={draft.notePlaceholder} />
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="確認" pendingLabel="記錄中…" />
    </form>
  );
}
