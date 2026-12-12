"use client";

import { useMemo, useReducer, type ReactNode } from "react";
import { useDialogForm } from "@/core/ui/dialog";
import { FormButtons } from "@/core/ui/form-buttons";
import { FormFeedback, type FormState } from "@/core/ui/form-message";
import { SegmentedControl } from "@/core/ui/segmented-control";
import { ENTRY_KINDS, TRANSACTION_KIND_LABELS, type EntryKind } from "../../../lib/kinds";
import { lastAccountPref, lastTransferToPref, pickAccount, pickOtherAccount } from "../../last-used";
import { accountGroupOf, cannotTransfer, entryAccounts, entryChoiceReducer, initialEntryChoice, transferOptions, type AccountGroup, type ChoiceStart, type EntryAccounts } from "./entry-choice";
import { AccountSelect, AmountField, CategoryChips, DateField, NoteField, type SelectableAccount } from "./fields";
import type { CategoryOption, EntryDraft } from "./options";

const ENTRY_KIND_OPTIONS = ENTRY_KINDS.map((kind) => ({ id: kind, label: TRANSACTION_KIND_LABELS[kind] }));
const ACCOUNT_GROUP_OPTIONS: { id: AccountGroup; label: string }[] = [
  { id: "deposit", label: "銀行帳戶" },
  { id: "credit", label: "信用卡" },
];

/**
 * 記帳與固定收支共用 連動的規則在 entry-choice.ts
 * accounts 是轉帳能選的帳戶 groups 只有記一筆給 收支分銀行帳戶與信用卡
 */
export function useEntryChoice(accounts: readonly SelectableAccount[], categories: readonly CategoryOption[], start: () => ChoiceStart, arrange: boolean, groups?: Record<AccountGroup, readonly SelectableAccount[]>) {
  const reducer = useMemo(() => entryChoiceReducer(accounts, categories, groups), [accounts, categories, groups]);
  // 視窗打開才算繪 預設值只算一次 這時也讀得到上次用的帳戶
  const [choice, dispatch] = useReducer(reducer, undefined, () => initialEntryChoice(start(), accounts, arrange));

  return {
    ...choice,
    cannotTransfer: cannotTransfer(choice),
    changeKind: (kind: EntryKind) => dispatch({ type: "kind", kind }),
    changeAccount: (id: number) => dispatch({ type: "account", id }),
    changeCounter: (id: number) => dispatch({ type: "counter", id }),
    changeGroup: (group: AccountGroup) => dispatch({ type: "group", group }),
    setCategoryId: (id: number | null) => dispatch({ type: "category", id }),
  };
}

type EntryChoiceControls = ReturnType<typeof useEntryChoice>;

/** 收支沒有銀行帳戶與信用卡可以選 例如只有證券帳戶 */
const noEntryAccount = (accounts: EntryAccounts<SelectableAccount>) => accounts.deposit.length + accounts.credit.length === 0;

/** 照站長選的樣稿 帳戶撐滿一列 日期與備註並排 */
function EntryFields({ choice, accounts, categories, amount, children }: { choice: EntryChoiceControls; accounts: EntryAccounts<SelectableAccount>; categories: readonly CategoryOption[]; amount?: number; children: ReactNode }) {
  const isTransfer = choice.kind === "transfer";
  return (
    <>
      <SegmentedControl variant="field" label="類型" name="kind" options={ENTRY_KIND_OPTIONS} value={choice.kind} onChange={choice.changeKind} />
      <AmountField name="amount" label="金額（元）" defaultValue={amount} required autoFocus large placeholder="0" />
      {isTransfer ? (
        choice.cannotTransfer ? (
          <p className="notice">要有兩個以上的銀行帳戶才能轉帳，請先到「帳戶」頁新增。</p>
        ) : (
          <TransferAccounts choice={choice} accounts={accounts.transfer} />
        )
      ) : (
        <>
          <CategoryChips categories={categories.filter((category) => category.kind === choice.kind)} value={choice.categoryId} onChange={choice.setCategoryId} />
          <EntryAccountSelect choice={choice} accounts={accounts} />
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </>
  );
}

/** 先選銀行帳戶或信用卡 下拉只列那一類 只有一類時不用選 */
function EntryAccountSelect({ choice, accounts }: { choice: EntryChoiceControls; accounts: EntryAccounts<SelectableAccount> }) {
  if (noEntryAccount(accounts)) return <p className="notice">要有銀行帳戶或信用卡才能記收支，請先到「帳戶」頁新增。</p>;
  const both = accounts.deposit.length > 0 && accounts.credit.length > 0;
  const group = both ? accountGroupOf(accounts, choice.accountId) : accounts.deposit.length > 0 ? "deposit" : "credit";
  return (
    <AccountSelect
      name="accountId"
      label="帳戶"
      accounts={accounts[group]}
      value={choice.accountId}
      onChange={choice.changeAccount}
      above={both && <SegmentedControl variant="field" label="帳戶類型" options={ACCOUNT_GROUP_OPTIONS} value={group} onChange={choice.changeGroup} />}
    />
  );
}

/** 記帳與固定收支的轉帳共用 有持股的投資帳戶不列 */
export function TransferAccounts({ choice, accounts }: { choice: EntryChoiceControls; accounts: readonly SelectableAccount[] }) {
  const options = transferOptions(accounts, [choice.accountId, choice.counterId]);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <AccountSelect name="accountId" label="從（轉出）" accounts={options} value={choice.accountId} onChange={choice.changeAccount} />
      <AccountSelect name="counterAccountId" label="到（轉入）" accounts={options} value={choice.counterId} onChange={choice.changeCounter} />
    </div>
  );
}

type EntryFormProps = {
  /** 收支與轉帳各能選哪些由 entryAccounts 挑 證券帳戶只有修改舊紀錄時出現 */
  accounts: readonly SelectableAccount[];
  categories: readonly CategoryOption[];
  today: string;
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  /** 修改時帶入原本的紀錄 送出時帶著它的 id */
  entry?: EntryDraft;
  /** 從帳戶卡片打開時帶入這個帳戶 */
  accountId?: number;
  defaultKind?: EntryKind;
  /** 快速記帳 成功後記住這次用的帳戶 下次預設帶入 */
  remember?: boolean;
  onDone: (message: string | undefined) => void;
  onCancel: () => void;
};

/** 支出 收入與轉帳共用一張表單 換類型時打好的金額 日期 備註留著 */
export function EntryForm({ accounts, categories, today, action, entry, accountId, defaultKind = "expense", remember = false, onDone, onCancel }: EntryFormProps) {
  const keepAccount = entry?.accountId;
  const keepCounter = entry?.counterAccountId;
  const lists = useMemo(() => entryAccounts(accounts, [keepAccount, keepCounter]), [accounts, keepAccount, keepCounter]);
  const choice = useEntryChoice(
    lists.transfer,
    categories,
    () => {
      // 沒有指定也沒記住時銀行帳戶排前面 預設在銀行帳戶
      const account = entry?.accountId ?? pickAccount([...lists.deposit, ...lists.credit], accountId, remember ? lastAccountPref.read() : undefined);
      return {
        kind: entry?.kind ?? defaultKind,
        accountId: account,
        counterAccountId: entry?.counterAccountId ?? pickOtherAccount(lists.transfer, account, remember ? lastTransferToPref.read() : undefined),
        categoryId: entry?.categoryId ?? null,
      };
    },
    !entry,
    lists,
  );
  // 只在成功後記住 失敗時視窗留著 這次的選擇還不算數
  const { state, pending, formProps } = useDialogForm(action, (message) => {
    if (remember && choice.accountId) lastAccountPref.save(choice.accountId);
    if (remember && choice.kind === "transfer" && choice.counterId) lastTransferToPref.save(choice.counterId);
    onDone(message);
  });

  return (
    <form {...formProps} className="stack">
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <EntryFields choice={choice} accounts={lists} categories={categories} amount={entry?.amount}>
        <DateField defaultValue={entry?.date ?? today} today={today} />
        <NoteField defaultValue={entry?.note} />
      </EntryFields>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons
        pending={pending}
        onCancel={onCancel}
        label={entry ? "儲存" : "記錄"}
        pendingLabel={entry ? "儲存中…" : "記錄中…"}
        disabled={choice.cannotTransfer || (choice.kind !== "transfer" && noEntryAccount(lists))}
      />
    </form>
  );
}
