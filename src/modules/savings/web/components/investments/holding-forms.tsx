"use client";

import { useId, useState, type ChangeEvent } from "react";
import { useDialogForm } from "@/core/ui/dialog";
import { Fact, FactList } from "@/core/ui/fact-list";
import { FormButtons } from "@/core/ui/form-buttons";
import { FormFeedback } from "@/core/ui/form-message";
import { SegmentedControl } from "@/core/ui/segmented-control";
import { formatSlashDate, type DateKey } from "../../../lib/dates";
import type { SplitKind } from "../../../lib/holding-fields";
import { formatTwd } from "../../../lib/money";
import type { HoldingView } from "../../account-details";
import { buyHoldingAction, createHoldingAction, sellHoldingAction, splitHoldingAction, updateHoldingAction } from "../../actions-investments";
import { splitPreview } from "../../form-math";
import { formatShares, priceText } from "../../format";
import { pickAccount } from "../../last-used";
import { AccountSelect, AmountField, NoteField, TradeDateFields } from "../forms/fields";
import type { AccountOption } from "../forms/options";

type DoneProps = { onDone: (message: string | undefined) => void; onCancel: () => void };

type SharesFieldProps = {
  name?: string;
  label?: string;
  defaultValue?: number | null;
  /** 要跟著別的欄位估算時改成受控 例如定期定額照成交價估股數 */
  value?: string;
  onValueChange?: (text: string) => void;
  autoFocus?: boolean;
  hint?: string;
  /** 說明寫在欄位外面時給它的 id 報讀器一樣會念 */
  describedBy?: string;
};

/** 台股最小單位是 1 股 只收整數 用文字欄位 手機一樣跳數字鍵盤 */
export function SharesField({ name = "shares", label = "股數", defaultValue, value, onValueChange, autoFocus = false, hint, describedBy }: SharesFieldProps) {
  const id = useId();
  const controlled = value !== undefined ? { value, onChange: (event: ChangeEvent<HTMLInputElement>) => onValueChange?.(event.target.value) } : { defaultValue: defaultValue ?? undefined };
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <input
        id={id}
        name={name}
        inputMode="numeric"
        autoComplete="off"
        required
        {...controlled}
        data-autofocus={autoFocus || undefined}
        aria-describedby={hint ? `${id}-hint` : describedBy}
        className="input text-right font-semibold fin-num tabular-nums"
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink">
          {hint}
        </p>
      )}
    </div>
  );
}

/** 照券商 App 的庫存頁填 代號找不到時伺服器會說 */
export function AddHoldingForm({ accountId, onDone, onCancel }: { accountId: number } & DoneProps) {
  const { state, pending, formProps } = useDialogForm(createHoldingAction, onDone);
  const symbolId = useId();
  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="accountId" value={accountId} />
      <div className="field">
        <label htmlFor={symbolId} className="field-label">
          代號
        </label>
        <input id={symbolId} name="symbol" required maxLength={6} autoComplete="off" autoCapitalize="characters" placeholder="例如 006208" data-autofocus className="input uppercase" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SharesField label="目前股數" />
        <AmountField name="cost" label="目前總成本（元）" required />
      </div>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="新增" pendingLabel="查詢代號中…" />
    </form>
  );
}

/** 配股或跟券商 App 對不上時直接改 不產生紀錄 */
export function EditHoldingForm({ holding, onDone, onCancel }: { holding: HoldingView } & DoneProps) {
  const { state, pending, formProps } = useDialogForm(updateHoldingAction, onDone);
  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="id" value={holding.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SharesField label="目前股數" defaultValue={holding.shares} autoFocus />
        <AmountField name="cost" label="目前總成本（元）" defaultValue={holding.cost} required />
      </div>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="儲存" pendingLabel="儲存中…" />
    </form>
  );
}

const SPLIT_OPTIONS = [
  { id: "split", label: "分割（股數變多）" },
  { id: "reverse", label: "反分割（股數變少）" },
] as const satisfies readonly { id: SplitKind; label: string }[];

/** 分割或反分割生效後照比例換算股數 總成本不變 不產生紀錄 */
export function SplitHoldingForm({ holding, onDone, onCancel }: { holding: HoldingView } & DoneProps) {
  const { state, pending, formProps } = useDialogForm(splitHoldingAction, onDone);
  const [kind, setKind] = useState<SplitKind>("split");
  const [ratio, setRatio] = useState("");
  const ratioId = useId();
  const split = kind === "split";
  const preview = splitPreview(holding, kind, ratio);

  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="id" value={holding.id} />
      <div className="field">
        <span className="field-label">種類</span>
        <SegmentedControl variant="field" label="種類" name="kind" options={SPLIT_OPTIONS} value={kind} onChange={setKind} />
      </div>
      <div className="field">
        <label htmlFor={ratioId} className="field-label">
          比例<span className="sr-only">：{split ? "1 股變成幾股" : "幾股併成 1 股"}</span>
        </label>
        <div className="flex flex-wrap items-center gap-2 font-semibold text-ink">
          {split && <span aria-hidden>1 股變成</span>}
          <input
            id={ratioId}
            name="ratio"
            inputMode="numeric"
            autoComplete="off"
            required
            value={ratio}
            onChange={(event) => setRatio(event.target.value)}
            data-autofocus
            className="input w-24 text-center text-lg font-semibold fin-num tabular-nums"
          />
          <span aria-hidden>{split ? "股" : "股併成 1 股"}</span>
        </div>
      </div>
      <dl aria-live="polite" className="panel grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1.5 text-ink fin-num tabular-nums">
        <SplitRow label="股數" before={preview.shares} after={preview.after?.shares} />
        <SplitRow label="均價" before={preview.average ?? "—"} after={preview.after ? (preview.after.average ?? "—") : undefined} />
        <SplitRow label="總成本" before={formatTwd(holding.cost)} after="不變" />
      </dl>
      <p className="text-sm text-ink">照券商帳上的股數確認一次；股數不是整數時無條件捨去（零股照券商處理）。</p>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="儲存" pendingLabel="儲存中…" />
    </form>
  );
}

/** 比例還沒填好時換算後寫一條線 */
function SplitRow({ label, before, after }: { label: string; before: string; after: string | undefined }) {
  return (
    <div className="contents">
      <dt>{label}</dt>
      <dd className="contents">
        <span className="font-semibold">{before}</span>
        <span className="font-bold text-brand">→</span>
        <span className="font-semibold">{after ?? "—"}</span>
      </dd>
    </div>
  );
}

type BuySellFormProps = {
  side: "buy" | "sell";
  holding: HoldingView;
  /** 啟用中的存款帳戶 買進從這裡扣款 賣出入帳到這裡 */
  accounts: AccountOption[];
  today: DateKey;
} & DoneProps;

/** 金額照券商的成交填 買進含手續費 賣出是實際入帳 */
export function BuySellForm({ side, holding, accounts, today, onDone, onCancel }: BuySellFormProps) {
  const buy = side === "buy";
  const { state, pending, formProps } = useDialogForm(buy ? buyHoldingAction : sellHoldingAction, onDone);

  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="holdingId" value={holding.id} />
      <FactList>
        <Fact label="目前持股">{formatShares(holding.shares)}</Fact>
        {holding.closeCents !== null && holding.quoteDate !== null && <Fact label={`${formatSlashDate(holding.quoteDate)} 收盤`}>{priceText(holding.closeCents)}</Fact>}
      </FactList>
      <div className="grid gap-4 sm:grid-cols-2">
        <SharesField label={buy ? "買進股數" : "賣出股數"} autoFocus />
        <AmountField name="amount" label={buy ? "實際扣款（含手續費）" : "實際入帳"} required />
      </div>
      <AccountSelect name={buy ? "fromAccountId" : "toAccountId"} label={buy ? "扣款帳戶" : "入帳帳戶"} accounts={accounts} defaultValue={pickAccount(accounts, holding.settlementAccountId)} />
      <TradeDateFields side={side} defaultDate={today} today={today} />
      <NoteField placeholder={`留空會寫「${buy ? "買進" : "賣出"} ${holding.symbol} N 股」`} />
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label={buy ? "記下買進" : "記下賣出"} pendingLabel="記錄中…" />
    </form>
  );
}
