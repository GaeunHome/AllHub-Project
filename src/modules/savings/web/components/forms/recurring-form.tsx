"use client";

import Link from "next/link";
import { useReducer, useState, type Dispatch, type ReactNode } from "react";
import { taipeiInstant } from "@/core/time";
import { useDialogForm } from "@/core/ui/dialog";
import { FormButtons } from "@/core/ui/form-buttons";
import { FormFeedback } from "@/core/ui/form-message";
import { SegmentedControl } from "@/core/ui/segmented-control";
import { HOLIDAY_RULES, HOLIDAY_RULE_LABELS, INTERVAL_LABELS, INTERVAL_MONTHS, NAME_MAX_LENGTH } from "../../../lib/kinds";
import { dateToMonth, formatMonth, monthToDate } from "../../../lib/month";
import { createRecurringAction, updateRecurringAction } from "../../actions-recurring";
import { defaultIncomeCategory, nextRunText } from "../../form-math";
import { pickAccount, pickOtherAccount } from "../../last-used";
import { SAVINGS_PATHS, type RecurringPreset } from "../../paths";
import { TransferAccounts, useEntryChoice } from "./entry-form";
import { AccountSelect, AmountField, CategoryChips, CheckboxField, DayOfMonthSelect, type SelectableAccount } from "./fields";
import type { CategoryOption, HoldingOption, RecurringDraft } from "./options";
import {
  PRESET_TYPES,
  RECURRING_TYPE_LABELS,
  effectiveMode,
  entryKindOf,
  initialRecurringState,
  parseHolidayRule,
  parseInterval,
  presetOf,
  recurringFormReducer,
  startMonthOptions,
  type RecurringType,
} from "./recurring-choice";

type RecurringFormProps = {
  accounts: readonly SelectableAccount[];
  categories: readonly CategoryOption[];
  /** 定期定額能選的持股 啟用中的投資帳戶裡的 修改時多列原本選的 */
  holdings: readonly HoldingOption[];
  today: string;
  onDone: (message: string | undefined) => void;
  onCancel: () => void;
} & (
  // 修改時照規則所在的那一區 新增時是每月固定頁的哪一區 薪水與定期定額不用選類型
  { rule: RecurringDraft; preset?: undefined } | { rule?: undefined; preset: RecurringPreset }
);

const typeOptions = (types: readonly RecurringType[]) => types.map((type) => ({ id: type, label: RECURRING_TYPE_LABELS[type] }));

const NAME_PLACEHOLDERS: Record<RecurringType, string> = { expense: "例如：Netflix、房租", income: "例如：薪水", transfer: "例如：每月存錢", regular: "例如：006208 定期定額" };

/** 下面一行即時寫出下一期的日期 含假日調整 */
export function RecurringForm(props: RecurringFormProps) {
  const { rule, accounts: allAccounts, categories, holdings, today, onDone, onCancel } = props;
  const preset = props.rule ? presetOf(props.rule) : props.preset;
  // 薪水不能入帳到信用卡 有持股的投資帳戶也不能 原本選的留著 儲存時才不會默默換掉
  const accounts = preset === "salary" ? allAccounts.filter((account) => (account.kind !== "credit" && !account.withHoldings) || account.id === rule?.accountId) : allAccounts;
  const types = PRESET_TYPES[preset];
  const [form, dispatch] = useReducer(recurringFormReducer, undefined, () => initialRecurringState(rule, preset, today));
  const choice = useEntryChoice(
    accounts,
    categories,
    () => {
      const account = rule?.accountId ?? pickAccount(accounts);
      // 新增薪水時先選好薪水這個分類
      const categoryId = rule ? rule.categoryId : form.allocate ? (defaultIncomeCategory(categories) ?? null) : null;
      return { kind: rule?.kind ?? entryKindOf(form.type), accountId: account, counterAccountId: rule?.counterAccountId ?? pickOtherAccount(accounts, account), categoryId };
    },
    !rule,
  );
  const { state, pending, formProps } = useDialogForm(rule ? updateRecurringAction : createRecurringAction, onDone);

  const deposits = accounts.filter((account) => account.kind === "deposit");
  const [regularAccount, setRegularAccount] = useState(() => pickAccount(deposits, rule?.holdingId ? rule.accountId : undefined));
  const [holdingId, setHoldingId] = useState(() => pickAccount(holdings, rule?.holdingId));
  const holding = holdings.find((option) => option.id === holdingId);

  const changeType = (type: RecurringType) => {
    dispatch({ type: "type", value: type });
    if (type !== "regular") choice.changeKind(type);
  };

  const mode = effectiveMode(form);
  const isRegular = form.type === "regular";
  const cannotRegular = isRegular && (holdings.length === 0 || deposits.length === 0);
  // 新增的從今天起算 之前的日期不補 用伺服器給的台北今天才跟伺服器算的一樣
  const createdAt = rule ? new Date(rule.createdAt) : taipeiInstant(today);
  const startMonth = form.intervalMonths === 1 ? null : monthToDate(form.startMonth);
  // 台股休市不成交 定期定額一律順延 伺服器也照這樣存
  const holidayRule = isRegular ? "after" : form.holidayRule;
  const next =
    rule && !rule.active
      ? "已停用：恢復後才會記帳"
      : nextRunText({ dayOfMonth: form.day, intervalMonths: form.intervalMonths, startMonth, holidayRule, lastPostedMonth: rule?.lastPostedMonth ?? null, createdAt, mode }, today, !rule);

  return (
    <form {...formProps} className="stack">
      {rule && <input type="hidden" name="id" value={rule.id} />}
      {/* 表單不再顯示備註 修改舊規則時原樣送回 */}
      {rule?.note && <input type="hidden" name="note" value={rule.note} />}
      <input type="hidden" name="kind" value={entryKindOf(form.type)} />
      {types.length > 1 && <SegmentedControl variant="field" label="類型" options={typeOptions(types)} value={form.type} onChange={changeType} />}
      {preset === "salary" && <input type="hidden" name="allocate" value="on" />}
      <label className="field">
        <span className="field-label">名稱（選填）</span>
        <input name="name" maxLength={NAME_MAX_LENGTH} defaultValue={rule?.name ?? ""} placeholder={NAME_PLACEHOLDERS[form.type]} autoComplete="off" data-autofocus className="input" />
      </label>
      <AmountField name="amount" label={isRegular ? "約定金額（元）" : "預計金額（元）"} defaultValue={rule?.amount} required placeholder="0" />
      {isRegular ? (
        <RegularFields deposits={deposits} holdings={holdings} accountId={regularAccount} onAccountChange={setRegularAccount} holdingId={holdingId} onHoldingChange={setHoldingId} />
      ) : form.type === "transfer" ? (
        choice.cannotTransfer ? (
          <p className="notice">要有兩個以上的帳戶才能轉帳，請先新增帳戶。</p>
        ) : (
          <TransferAccounts choice={choice} accounts={accounts} />
        )
      ) : (
        <>
          <AccountSelect name="accountId" label={preset === "salary" ? "入帳帳戶" : "帳戶"} accounts={accounts} value={choice.accountId} onChange={choice.changeAccount} />
          <CategoryChips categories={categories.filter((category) => category.kind === choice.kind)} value={choice.categoryId} onChange={choice.setCategoryId} />
        </>
      )}
      {isRegular && holding && <input type="hidden" name="counterAccountId" value={holding.accountId} />}
      <ScheduleFields form={form} dispatch={dispatch} today={today} savedStartMonth={rule?.startMonth ? dateToMonth(rule.startMonth) : null} next={next} fixedHoliday={isRegular} />
      {/* 以前記在其他固定收支的 Netflix 打勾就搬到訂閱 */}
      {form.type === "expense" && <CheckboxField name="subscription" label="這是訂閱，續訂前 3 天提醒我" defaultChecked={rule ? rule.subscription : preset === "subscription"} />}
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label={rule ? "儲存" : "新增"} pendingLabel={rule ? "儲存中…" : "新增中…"} icon={rule ? "check" : "plus"} disabled={(form.type === "transfer" && choice.cannotTransfer) || cannotRegular} />
    </form>
  );
}

type RegularFieldsProps = {
  deposits: readonly SelectableAccount[];
  holdings: readonly HoldingOption[];
  accountId: number | undefined;
  onAccountChange: (id: number) => void;
  holdingId: number | undefined;
  onHoldingChange: (id: number) => void;
};

/** 從存款帳戶扣款 買進投資帳戶裡的一檔 轉入的帳戶由伺服器照持股決定 */
function RegularFields({ deposits, holdings, accountId, onAccountChange, holdingId, onHoldingChange }: RegularFieldsProps): ReactNode {
  if (holdings.length === 0) {
    return (
      <p className="notice">
        <span>
          先到
          <Link href={SAVINGS_PATHS.investments} className="link">
            投資
          </Link>
          新增要定期定額的那一檔。
        </span>
      </p>
    );
  }
  if (deposits.length === 0) return <p className="notice">要有存款帳戶才能扣款，請先新增帳戶。</p>;
  // 只有一個投資帳戶時不必寫帳戶 選單才放得下名稱
  const manyAccounts = new Set(holdings.map((holding) => holding.accountId)).size > 1;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AccountSelect name="accountId" label="扣款帳戶" accounts={deposits} value={accountId} onChange={onAccountChange} />
      <label className="field">
        <span className="field-label">哪一檔</span>
        <select name="holdingId" required value={holdingId ?? ""} onChange={(event) => onHoldingChange(Number(event.target.value))} className="input">
          {holdings.map((holding) => (
            <option key={holding.id} value={holding.id}>
              {holding.symbol} {holding.name}
              {holding.active ? (manyAccounts ? `（${holding.accountName}）` : "") : `（${holding.accountName}，已停用）`}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

type ScheduleFieldsProps = {
  form: ReturnType<typeof initialRecurringState>;
  dispatch: Dispatch<Parameters<typeof recurringFormReducer>[1]>;
  today: string;
  /** 修改時原本的開始月份 選單才列得到它 */
  savedStartMonth: string | null;
  /** 下一次是哪天 改日期或遇假日時馬上念出來 */
  next: string;
  /** 定期定額 遇假日一律順延 不給選 */
  fixedHoliday: boolean;
};

/** 多久一次 從哪個月開始 日期與遇假日 */
function ScheduleFields({ form, dispatch, today, savedStartMonth, next, fixedHoliday }: ScheduleFieldsProps) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span className="field-label">多久一次</span>
          <select name="intervalMonths" value={form.intervalMonths} onChange={(event) => dispatch({ type: "interval", value: parseInterval(Number(event.target.value)) })} className="input">
            {INTERVAL_MONTHS.map((months) => (
              <option key={months} value={months}>
                {INTERVAL_LABELS[months]}
              </option>
            ))}
          </select>
        </label>
        {form.intervalMonths !== 1 && (
          <label className="field">
            <span className="field-label">從哪個月開始</span>
            <select name="startMonth" value={form.startMonth} onChange={(event) => dispatch({ type: "startMonth", value: event.target.value })} className="input">
              {startMonthOptions(today, savedStartMonth).map((month) => (
                <option key={month} value={month}>
                  {formatMonth(month)}
                </option>
              ))}
            </select>
          </label>
        )}
        <DayOfMonthSelect name="dayOfMonth" label="日期" value={form.day} onValueChange={(day) => dispatch({ type: "day", value: day })} />
        {fixedHoliday ? (
          <input type="hidden" name="holidayRule" value="after" />
        ) : (
          <label className="field">
            <span className="field-label">遇假日</span>
            <select name="holidayRule" value={form.holidayRule} onChange={(event) => dispatch({ type: "holidayRule", value: parseHolidayRule(event.target.value) })} className="input">
              {HOLIDAY_RULES.map((value) => (
                <option key={value} value={value}>
                  {HOLIDAY_RULE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {fixedHoliday && <p className="text-ink">遇假日順延到下一個營業日，前一個營業日扣款</p>}
      {/* 改日期或遇假日時馬上念出新的日子 */}
      <p aria-live="polite" className="text-ink">
        {next}
      </p>
    </>
  );
}
