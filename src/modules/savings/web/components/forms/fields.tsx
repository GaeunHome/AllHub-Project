"use client";

import { useId, useState, type ChangeEvent, type ReactNode } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { MIN_DATE, addDays, parseDate, type DateKey } from "../../../lib/dates";
import { MAX_SETTLE_DAYS, prepayDateOf, refundDateOf, settleDateOf } from "../../../lib/holding-fields";
import { LABEL_MAX_LENGTH, NAME_MAX_LENGTH, NOTE_MAX_LENGTH, categoryIconOf } from "../../../lib/kinds";
import { formatTwd } from "../../../lib/money";
import { UNCATEGORIZED_LABEL } from "../../entry-display";
import { pausedName } from "../../format";
import type { ChoiceAccount } from "./entry-choice";
import type { CategoryOption } from "./options";

// 瀏覽器只先擋空白與太長這類明顯的錯 金額與日期以伺服器的驗證為準

// legend 預設壓在 fieldset 框線上又不吃 gap 浮動後才跟其他標籤一樣排
export const LEGEND_CLASS = "field-label float-left";

type AmountFieldProps = {
  name: string;
  label: ReactNode;
  defaultValue?: number | null;
  /** 要即時試算時改成受控 例如更新餘額的差額 發薪分配的剩餘 */
  value?: string;
  onValueChange?: (text: string) => void;
  required?: boolean;
  autoFocus?: boolean;
  /** 記帳視窗的主角 字大一點也高一點 */
  large?: boolean;
  placeholder?: string;
  /** 欄位下面的說明 報讀器在欄位上會一起念 */
  hint?: ReactNode;
  /** 不用一直看的說明 放進標籤旁的 i 圓圈 */
  tip?: string;
  /** 給信用卡填負的溢繳 iPhone 的數字鍵盤沒有負號 所以改用一般鍵盤 */
  allowNegative?: boolean;
};

/**
 * 用文字欄位不用 number 手機一樣跳數字鍵盤 滑鼠滾輪也不會改到數字
 * 金額只收整數元 可以打千分位
 */
export function AmountField({ name, label, defaultValue, value, onValueChange, required = false, autoFocus = false, large = false, placeholder, hint, tip, allowNegative = false }: AmountFieldProps) {
  const id = useId();
  const controlled = value !== undefined ? { value, onChange: (event: ChangeEvent<HTMLInputElement>) => onValueChange?.(event.target.value) } : { defaultValue: defaultValue ?? undefined };
  return (
    <div className="field">
      <FieldLabel htmlFor={id} label={label} tip={tip} />
      <div className="relative flex items-center">
        <span aria-hidden className={`pointer-events-none absolute left-3.5 font-semibold text-ink-soft ${large ? "text-xl" : ""}`}>
          $
        </span>
        <input
          id={id}
          name={name}
          inputMode={allowNegative ? undefined : "numeric"}
          autoComplete="off"
          required={required}
          placeholder={placeholder}
          aria-describedby={hint ? `${id}-hint` : undefined}
          data-autofocus={autoFocus || undefined}
          {...controlled}
          className={`input pl-8 text-right font-semibold fin-num tabular-nums ${large ? "min-h-14 text-2xl" : ""}`}
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink">
          {hint}
        </p>
      )}
    </div>
  );
}

/** 標籤旁有 i 圓圈時不能用 label 包住按鈕 改用 htmlFor 對應 */
export function FieldLabel({ htmlFor, label, tip }: { htmlFor: string; label: ReactNode; tip?: string }) {
  const text = (
    <label htmlFor={htmlFor} className="field-label">
      {label}
    </label>
  );
  if (!tip) return text;
  return (
    <span className="flex items-center gap-1">
      {text}
      <InfoTip label={typeof label === "string" ? `${label}的說明` : "說明"}>{tip}</InfoTip>
    </span>
  );
}

export function NameField({ defaultValue, placeholder }: { defaultValue?: string; placeholder: string }) {
  return (
    <label className="field">
      <span className="field-label">名稱</span>
      <input name="name" required maxLength={NAME_MAX_LENGTH} defaultValue={defaultValue} placeholder={placeholder} autoComplete="off" data-autofocus className="input" />
    </label>
  );
}

/** 帳戶的用途 寫在帳戶名稱下面 */
export function LabelField({ defaultValue, placeholder }: { defaultValue?: string | null; placeholder: string }) {
  return (
    <label className="field">
      <span className="field-label">用途（選填）</span>
      <input name="label" maxLength={LABEL_MAX_LENGTH} defaultValue={defaultValue ?? ""} placeholder={placeholder} autoComplete="off" className="input" />
    </label>
  );
}

/**
 * 只能記到台北時間的今天 today 由伺服器算好傳進來
 * 比帳戶開始記帳早的也能記 只是不算進餘額 所以只擋太早的年份
 */
export function DateField({ defaultValue, today, autoFocus = false }: { defaultValue: string; today: string; autoFocus?: boolean }) {
  return (
    <label className="field">
      <span className="field-label">日期</span>
      <input type="date" name="date" required defaultValue={defaultValue} min={MIN_DATE} max={today} data-autofocus={autoFocus || undefined} className="input" />
    </label>
  );
}

type TradeDateFieldsProps = {
  side: "buy" | "sell";
  defaultDate: DateKey;
  /** 存過的交割日 沒有或剛好是預設的那天時跟著成交日走 */
  defaultSettle?: DateKey | null;
  /** 定期定額 券商在成交日的前一個營業日先扣款 */
  prepay?: boolean;
  /** 定期定額多扣的錢 大於 0 時多一格退款日 跟著成交日照隔一個營業日 */
  refund?: number;
  today: DateKey;
  autoFocus?: boolean;
};

/** 買賣的成交日與交割日 交割日照 T+2 跟著成交日 自己改過就不再跟著 */
export function TradeDateFields({ side, defaultDate, defaultSettle = null, prepay = false, refund = 0, today, autoFocus = false }: TradeDateFieldsProps) {
  const settleId = useId();
  const refundId = useId();
  const settleOf = prepay ? prepayDateOf : settleDateOf;
  const [date, setDate] = useState(defaultDate);
  const [chosen, setChosen] = useState(defaultSettle === null || defaultSettle === settleOf(defaultDate) ? null : defaultSettle);
  const [chosenRefund, setChosenRefund] = useState<string | null>(null);
  const valid = parseDate(date) !== null;
  const settle = chosen ?? (valid ? settleOf(date) : "");
  const refundDate = chosenRefund ?? (valid ? refundDateOf(date) : "");
  const buy = side === "buy";
  const tip = prepay ? "定期定額在成交日的前一個營業日先扣款，券商不同時照實際改" : `台股成交後第 2 個營業日才${buy ? "扣款" : "入帳"}，券商不同時照實際改`;
  return (
    // 扣款日的標籤有 i 圓圈比較高 對齊底部兩個輸入框才在同一條線
    <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
      <label className="field">
        <span className="field-label">成交日</span>
        <input type="date" name="date" value={date} required onChange={(event) => setDate(event.target.value)} min={MIN_DATE} max={today} data-autofocus={autoFocus || undefined} className="input" />
      </label>
      <div className="field">
        <FieldLabel htmlFor={settleId} label={buy ? "扣款日" : "入帳日"} tip={tip} />
        <input
          id={settleId}
          type="date"
          name="settleDate"
          value={settle}
          required
          onChange={(event) => setChosen(event.target.value)}
          // 定期定額的券商先扣款 其他照舊不早於成交日
          min={valid ? (prepay ? addDays(date, -MAX_SETTLE_DAYS) : date) : undefined}
          max={valid ? addDays(date, MAX_SETTLE_DAYS) : undefined}
          className="input"
        />
      </div>
      {refund > 0 && (
        <div className="field">
          <FieldLabel htmlFor={refundId} label="退款日" tip="多扣的錢成交後隔一個營業日退回，券商不同時照實際改" />
          <input
            id={refundId}
            type="date"
            name="refundDate"
            value={refundDate}
            required
            onChange={(event) => setChosenRefund(event.target.value)}
            min={valid ? date : undefined}
            max={valid ? addDays(date, MAX_SETTLE_DAYS) : undefined}
            aria-describedby={`${refundId}-hint`}
            className="input"
          />
          <p id={`${refundId}-hint`} className="text-sm text-ink">
            多扣的 {formatTwd(refund)} 這天退回
          </p>
        </div>
      )}
    </div>
  );
}

/** 帳戶的開始記帳日 可以選過去 補記之前的收支 onChange 給表單換金額欄位的名稱 */
export function StartDateField({ defaultValue, today, onChange }: { defaultValue: string; today: string; onChange: (date: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <FieldLabel htmlFor={id} label="開始記帳日" tip="金額填這天的數字，比這天早的紀錄已經算在裡面" />
      <input id={id} type="date" name="startDate" required defaultValue={defaultValue} min={MIN_DATE} max={today} onChange={(event) => onChange(event.target.value)} className="input" />
    </div>
  );
}

export function NoteField({ defaultValue, placeholder = "例如：午餐、高鐵票" }: { defaultValue?: string | null; placeholder?: string }) {
  return (
    <label className="field">
      <span className="field-label">備註（選填）</span>
      <input name="note" maxLength={NOTE_MAX_LENGTH} defaultValue={defaultValue ?? ""} placeholder={placeholder} autoComplete="off" className="input" />
    </label>
  );
}

/** kind 與扣款帳戶給繳卡費的連動用 選單本身只看名稱與停用 */
export type SelectableAccount = ChoiceAccount & { name: string; active?: boolean };

type AccountSelectProps = {
  name: string;
  label: string;
  accounts: readonly SelectableAccount[];
  /** 標籤與選單之間的控制項 例如記一筆先選銀行帳戶或信用卡 */
  above?: ReactNode;
} & ({ value: number | undefined; onChange: (id: number) => void } | { defaultValue: number | undefined });

/**
 * 轉帳要即時避開同一個帳戶時給 onChange 改成受控
 * 停用的只在修改舊紀錄時出現 要標出來
 */
export function AccountSelect({ name, label, accounts, above, ...state }: AccountSelectProps) {
  const id = useId();
  const controlled = "onChange" in state ? { value: state.value ?? "", onChange: (event: ChangeEvent<HTMLSelectElement>) => state.onChange(Number(event.target.value)) } : { defaultValue: state.defaultValue };
  // 中間有按鈕時不能用 label 包住 它會對到第一顆按鈕 改用 htmlFor
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {above}
      <select id={id} name={name} required {...controlled} className="input">
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {pausedName(account.name, account.active)}
          </option>
        ))}
      </select>
    </div>
  );
}

// 寬螢幕 36px 觸控裝置 44px 選到的用主色框起來
// radio 藏起來但留在膠囊裡 鍵盤的方向鍵照樣能換
const CHOICE_CHIP =
  "relative inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface-solid px-3.5 text-sm font-medium text-ink-soft transition-colors hover:text-ink has-[:checked]:border-[var(--brand)] has-[:checked]:bg-[var(--brand-soft)] has-[:checked]:font-semibold has-[:checked]:text-brand-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)] pointer-coarse:min-h-11";

/** 最後一個未分類讓選錯的人可以取消 */
export function CategoryChips({ categories, value, onChange }: { categories: readonly CategoryOption[]; value: number | null; onChange: (id: number | null) => void }) {
  return (
    <fieldset className="field min-w-0">
      <legend className={LEGEND_CLASS}>分類</legend>
      <div className="flex flex-wrap gap-2">
        {categories.map((category) => (
          <label key={category.id} className={CHOICE_CHIP}>
            <input type="radio" name="categoryId" value={category.id} checked={value === category.id} onChange={() => onChange(category.id)} className="sr-only" />
            <Icon name={categoryIconOf(category.icon ?? null, category.kind)} className="size-4" />
            {category.name}
          </label>
        ))}
        <label className={CHOICE_CHIP}>
          <input type="radio" name="categoryId" value="" checked={value === null} onChange={() => onChange(null)} className="sr-only" />
          {UNCATEGORIZED_LABEL}
        </label>
      </div>
    </fieldset>
  );
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

type DayOfMonthSelectProps = {
  name: string;
  label: string;
  defaultValue?: number | null;
  /** 要即時顯示下次日期時改成受控 */
  value?: number;
  onValueChange?: (day: number) => void;
  /** 信用卡的結帳日可以不設 */
  allowEmpty?: boolean;
  hint?: ReactNode;
  tip?: string;
};

/** 固定收支的日期與信用卡的結帳日 間隔不一定是每月 所以選項只寫幾日 */
export function DayOfMonthSelect({ name, label, defaultValue, value, onValueChange, allowEmpty = false, hint, tip }: DayOfMonthSelectProps) {
  const id = useId();
  const controlled = value !== undefined ? { value, onChange: (event: ChangeEvent<HTMLSelectElement>) => onValueChange?.(Number(event.target.value)) } : { defaultValue: defaultValue ?? "" };
  return (
    <div className="field">
      <FieldLabel htmlFor={id} label={label} tip={tip} />
      <select id={id} name={name} required={!allowEmpty} aria-describedby={hint ? `${id}-hint` : undefined} {...controlled} className="input">
        {allowEmpty && <option value="">未設定</option>}
        {DAYS.map((day) => (
          <option key={day} value={day}>
            {day} 日
          </option>
        ))}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink">
          {hint}
        </p>
      )}
    </div>
  );
}

type CheckboxFieldProps = {
  name: string;
  label: ReactNode;
  defaultChecked?: boolean;
  /** 要連動別的欄位時改成受控 */
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
};

/** 勾選時送出 on 整行都點得到 觸控裝置也有 44px 高 */
export function CheckboxField({ name, label, defaultChecked, checked, onCheckedChange }: CheckboxFieldProps) {
  const controlled = checked !== undefined ? { checked, onChange: (event: ChangeEvent<HTMLInputElement>) => onCheckedChange?.(event.target.checked) } : { defaultChecked };
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 self-start text-ink">
      <input type="checkbox" name={name} {...controlled} className="size-4.5 shrink-0" />
      {label}
    </label>
  );
}
