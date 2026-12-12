import type { AccountKind, CategoryKind, EntryKind } from "../../../lib/kinds";

// 記帳與固定收支的欄位連動 不依賴 React 才能直接測

/** 選填的欄位由頁面帶進來 沒帶就不做那一項 交給伺服器檢查 */
export type ChoiceAccount = { id: number; kind?: AccountKind; payFromAccountId?: number | null; withHoldings?: boolean };
type ChoiceCategory = { id: number; kind: CategoryKind };

/** cardPayment 是自動排成繳卡費的那張卡 自己改過轉出或轉入就清掉 */
export type EntryChoice = { kind: EntryKind; accountId: number | undefined; counterId: number | undefined; categoryId: number | null; cardPayment: number | null };

/** 記一筆的收支先選銀行帳戶或信用卡 固定收支不分 */
export type AccountGroup = "deposit" | "credit";

type EntryChoiceEvent =
  | { type: "kind"; kind: EntryKind }
  | { type: "account"; id: number }
  | { type: "counter"; id: number }
  | { type: "category"; id: number | null }
  | { type: "group"; group: AccountGroup };

export type ChoiceStart = { kind: EntryKind; accountId: number | undefined; counterAccountId: number | undefined; categoryId: number | null };

/** 記一筆能選的帳戶 站長要的 收支只有銀行帳戶與信用卡 轉帳只有銀行帳戶 */
export type EntryAccounts<T extends ChoiceAccount = ChoiceAccount> = Record<AccountGroup, T[]> & { transfer: T[] };

/** keep 是修改時原本的帳戶 證券帳戶或信用卡也留著 不然改不了舊資料 */
export function entryAccounts<T extends ChoiceAccount>(accounts: readonly T[], keep: readonly (number | null | undefined)[] = []): EntryAccounts<T> {
  const kept = (account: T) => keep.includes(account.id);
  return {
    deposit: accounts.filter((account) => account.kind === "deposit" || (kept(account) && account.kind !== "credit")),
    credit: accounts.filter((account) => account.kind === "credit"),
    transfer: accounts.filter((account) => account.kind === "deposit" || kept(account)),
  };
}

/** 修改時留著的證券帳戶跟銀行帳戶放在一起 */
export function accountGroupOf(groups: Record<AccountGroup, readonly ChoiceAccount[]>, accountId: number | undefined): AccountGroup {
  return groups.credit.some((account) => account.id === accountId) ? "credit" : "deposit";
}

/** 換一類時選那一類的第一個 本來就在那一類就不動 */
function pickIn(choice: EntryChoice, options: readonly ChoiceAccount[]): EntryChoice {
  if (options.length === 0 || options.some((account) => account.id === choice.accountId)) return choice;
  return { ...choice, accountId: options[0].id, cardPayment: null };
}

/** 繳卡費優先從卡設定的扣款帳戶轉出 不在選項裡就用第一個存款帳戶 */
function paymentSource(accounts: readonly ChoiceAccount[], card: ChoiceAccount): number | undefined {
  const deposits = accounts.filter((account) => account.id !== card.id && account.kind === "deposit");
  return deposits.find((account) => account.id === card.payFromAccountId)?.id ?? deposits[0]?.id;
}

/** 轉帳的選單 有持股的投資帳戶要用買進賣出 不列 已經選了的留著 修改舊紀錄才不會默默換掉 */
export function transferOptions<T extends ChoiceAccount>(accounts: readonly T[], keep: readonly (number | undefined)[]): T[] {
  return accounts.filter((account) => !account.withHoldings || keep.includes(account.id));
}

/** 換到轉帳時 有持股的投資帳戶換成能轉的帳戶 */
function transferable(choice: EntryChoice, accounts: readonly ChoiceAccount[]): EntryChoice {
  const allowed = transferOptions(accounts, []);
  const has = (id: number | undefined) => allowed.some((account) => account.id === id);
  const accountId = has(choice.accountId) ? choice.accountId : allowed[0]?.id;
  const counterId = has(choice.counterId) && choice.counterId !== accountId ? choice.counterId : allowed.find((account) => account.id !== accountId)?.id;
  return { ...choice, accountId, counterId };
}

/** 從信用卡轉帳多半是繳卡費 所以卡改當轉入 找不到扣款帳戶就不動 */
function arrangeCardPayment(choice: EntryChoice, accounts: readonly ChoiceAccount[]): EntryChoice {
  const card = accounts.find((account) => account.id === choice.accountId && account.kind === "credit");
  const source = card && paymentSource(accounts, card);
  if (!card || source === undefined) return choice;
  return { ...choice, accountId: source, counterId: card.id, cardPayment: card.id };
}

function changeKind(choice: EntryChoice, kind: EntryKind, accounts: readonly ChoiceAccount[], categories: readonly ChoiceCategory[]): EntryChoice {
  // 清掉不符合新類型的分類 打好的金額 日期 備註都留著
  const categoryId = categories.some((category) => category.id === choice.categoryId && category.kind === kind) ? choice.categoryId : null;
  const next = { ...choice, kind, categoryId };
  if (kind === "transfer" && choice.kind !== "transfer") return arrangeCardPayment(transferable(next, accounts), accounts);
  // 自動排的繳卡費沒動過就換回收支 帳戶回到那張卡
  if (kind !== "transfer" && choice.kind === "transfer" && choice.cardPayment !== null && choice.counterId === choice.cardPayment) {
    return { ...next, accountId: choice.cardPayment, counterId: choice.accountId, cardPayment: null };
  }
  return next;
}

function reduceChoice(choice: EntryChoice, event: EntryChoiceEvent, accounts: readonly ChoiceAccount[], categories: readonly ChoiceCategory[], groups: Record<AccountGroup, readonly ChoiceAccount[]> | undefined): EntryChoice {
  switch (event.type) {
    case "kind":
      return changeKind(choice, event.kind, accounts, categories);
    case "account":
      return { ...choice, accountId: event.id, counterId: event.id === choice.counterId ? choice.accountId : choice.counterId, cardPayment: null };
    case "counter":
      return { ...choice, accountId: event.id === choice.accountId ? choice.counterId : choice.accountId, counterId: event.id, cardPayment: null };
    case "category":
      return { ...choice, categoryId: event.id };
    case "group":
      return groups ? pickIn(choice, groups[event.group]) : choice;
  }
}

/**
 * 轉出和轉入撞到同一個帳戶時兩邊對調 accounts 是轉帳能選的帳戶 categories 是表單的選項
 * groups 是記一筆收支的兩類 固定收支不給
 */
export function entryChoiceReducer(accounts: readonly ChoiceAccount[], categories: readonly ChoiceCategory[], groups?: Record<AccountGroup, readonly ChoiceAccount[]>) {
  return (choice: EntryChoice, event: EntryChoiceEvent): EntryChoice => {
    const next = reduceChoice(choice, event, accounts, categories, groups);
    // 只有信用卡時轉帳挑不到帳戶 換回收支要補回來
    return groups && next.kind !== "transfer" ? pickIn(next, [...groups.deposit, ...groups.credit]) : next;
  };
}

/** arrange 是新的紀錄 一開始就是轉帳又是卡時排成繳卡費 修改舊紀錄照原本的 */
export function initialEntryChoice(start: ChoiceStart, accounts: readonly ChoiceAccount[], arrange: boolean): EntryChoice {
  const choice: EntryChoice = { kind: start.kind, accountId: start.accountId, counterId: start.counterAccountId, categoryId: start.categoryId, cardPayment: null };
  return arrange && choice.kind === "transfer" ? arrangeCardPayment(transferable(choice, accounts), accounts) : choice;
}

/** 轉帳要有另一個帳戶可以轉入 */
export function cannotTransfer(choice: EntryChoice): boolean {
  return choice.kind === "transfer" && (choice.counterId === undefined || choice.accountId === undefined);
}
