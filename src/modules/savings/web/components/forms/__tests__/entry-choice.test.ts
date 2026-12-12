import { describe, expect, it } from "vitest";
import { accountGroupOf, cannotTransfer, entryAccounts, entryChoiceReducer, initialEntryChoice, transferOptions, type EntryChoice } from "../entry-choice";

const ACCOUNTS = [
  { id: 1, kind: "deposit" as const },
  { id: 2, kind: "deposit" as const },
  { id: 4, kind: "investment" as const },
  { id: 3, kind: "credit" as const, payFromAccountId: 2 },
  { id: 5, kind: "credit" as const, payFromAccountId: null },
];
const CATEGORIES = [
  { id: 11, kind: "expense" as const },
  { id: 21, kind: "income" as const },
];
const reduce = entryChoiceReducer(ACCOUNTS, CATEGORIES);
const choice = (fields: Partial<EntryChoice>): EntryChoice => ({ kind: "expense", accountId: 1, counterId: 2, categoryId: null, cardPayment: null, ...fields });

describe("換類型", () => {
  it("換到另一種收支_不符合的分類清掉（選到「未分類」）", () => {
    expect(reduce(choice({ categoryId: 11 }), { type: "kind", kind: "income" })).toMatchObject({ kind: "income", categoryId: null });
  });

  it("分類還是同一種收支（例如轉帳再換回支出前沒動）_留著", () => {
    expect(reduce(choice({ categoryId: 11 }), { type: "kind", kind: "expense" })).toMatchObject({ kind: "expense", categoryId: 11 });
  });

  it("存款帳戶換成轉帳_照原本的帳戶轉出", () => {
    expect(reduce(choice({}), { type: "kind", kind: "transfer" })).toMatchObject({ kind: "transfer", accountId: 1, counterId: 2 });
  });
});

describe("轉出和轉入撞到同一個帳戶：兩邊對調", () => {
  it("轉出選了轉入的帳戶_轉入換成原本的轉出", () => {
    expect(reduce(choice({ kind: "transfer" }), { type: "account", id: 2 })).toMatchObject({ accountId: 2, counterId: 1 });
  });

  it("轉入選了轉出的帳戶_轉出換成原本的轉入", () => {
    expect(reduce(choice({ kind: "transfer" }), { type: "counter", id: 1 })).toMatchObject({ accountId: 2, counterId: 1 });
  });

  it("選了別的帳戶_另一邊不動", () => {
    expect(reduce(choice({ kind: "transfer" }), { type: "account", id: 4 })).toMatchObject({ accountId: 4, counterId: 2 });
  });
});

describe("繳卡費：信用卡當轉入的帳戶（存款 → 卡）", () => {
  it("從信用卡打開（帳戶是卡）再換成轉帳_轉出是卡的扣款帳戶、轉入是卡", () => {
    expect(reduce(choice({ accountId: 3, counterId: 1 }), { type: "kind", kind: "transfer" })).toMatchObject({ kind: "transfer", accountId: 2, counterId: 3 });
  });

  it("卡沒設扣款帳戶_轉出是第一個存款帳戶", () => {
    expect(reduce(choice({ accountId: 5, counterId: 1 }), { type: "kind", kind: "transfer" })).toMatchObject({ accountId: 1, counterId: 5 });
  });

  it("扣款帳戶不在選項裡（停用了）_改用第一個存款帳戶", () => {
    const reducer = entryChoiceReducer(
      ACCOUNTS.filter((account) => account.id !== 2),
      CATEGORIES,
    );

    expect(reducer(choice({ accountId: 3, counterId: 1 }), { type: "kind", kind: "transfer" })).toMatchObject({ accountId: 1, counterId: 3 });
  });

  it("沒動過轉出與轉入就換回支出_帳戶回到那張卡", () => {
    const transfer = reduce(choice({ accountId: 3, counterId: 1 }), { type: "kind", kind: "transfer" });

    expect(reduce(transfer, { type: "kind", kind: "expense" })).toMatchObject({ kind: "expense", accountId: 3 });
  });

  it("自己改過轉出或轉入再換回支出_照改過的，不再動帳戶", () => {
    const transfer = reduce(choice({ accountId: 3, counterId: 1 }), { type: "kind", kind: "transfer" });
    const edited = reduce(transfer, { type: "account", id: 4 });

    expect(reduce(edited, { type: "kind", kind: "expense" })).toMatchObject({ kind: "expense", accountId: 4 });
  });

  it("只有信用卡（沒有可以扣款的帳戶）_不重排", () => {
    const reducer = entryChoiceReducer([ACCOUNTS[3]], CATEGORIES);

    expect(reducer(choice({ accountId: 3, counterId: undefined }), { type: "kind", kind: "transfer" })).toMatchObject({ accountId: 3, counterId: undefined });
  });
});

describe("打開時的預設", () => {
  it("新的紀錄預設就是轉帳、帳戶是卡_一開始就排成繳卡費", () => {
    expect(initialEntryChoice({ kind: "transfer", accountId: 3, counterAccountId: 1, categoryId: null }, ACCOUNTS, true)).toMatchObject({ accountId: 2, counterId: 3 });
  });

  it("修改舊的轉帳（卡 → 存款，例如退款）_照原本的，不重排", () => {
    expect(initialEntryChoice({ kind: "transfer", accountId: 3, counterAccountId: 1, categoryId: null }, ACCOUNTS, false)).toMatchObject({ accountId: 3, counterId: 1 });
  });
});

describe("cannotTransfer：轉帳要有另一個帳戶可以轉入", () => {
  it("轉帳但沒有轉入的帳戶（只有一個帳戶）_不能送出", () => {
    expect(cannotTransfer(choice({ kind: "transfer", counterId: undefined }))).toBe(true);
  });

  it("兩邊都有帳戶、或不是轉帳_可以", () => {
    expect(cannotTransfer(choice({ kind: "transfer" }))).toBe(false);
    expect(cannotTransfer(choice({ counterId: undefined }))).toBe(false);
  });
});

describe("有持股的投資帳戶不能一般轉帳（伺服器擋下，要用買進或賣出）", () => {
  const HELD = [{ id: 1, kind: "deposit" as const }, { id: 4, kind: "investment" as const, withHoldings: true }, { id: 2, kind: "deposit" as const }, { id: 6, kind: "investment" as const }];
  const reduceHeld = entryChoiceReducer(HELD, CATEGORIES);

  it("轉帳的選單不列它；修改舊的轉帳時原本選的留著，儲存時才不會默默換掉", () => {
    expect(transferOptions(HELD, []).map((account) => account.id)).toEqual([1, 2, 6]);
    expect(transferOptions(HELD, [4, 2]).map((account) => account.id)).toEqual([1, 4, 2, 6]);
  });

  it("從它換成轉帳_轉出改成第一個能轉的帳戶，轉入避開同一個", () => {
    expect(reduceHeld(choice({ accountId: 4, counterId: 1 }), { type: "kind", kind: "transfer" })).toMatchObject({ kind: "transfer", accountId: 1, counterId: 2 });
    expect(reduceHeld(choice({ accountId: 1, counterId: 4 }), { type: "kind", kind: "transfer" })).toMatchObject({ accountId: 1, counterId: 2 });
  });

  it("新的紀錄一開始就是轉帳_一樣避開它；收支照樣可以記在它身上", () => {
    expect(initialEntryChoice({ kind: "transfer", accountId: 4, counterAccountId: 1, categoryId: null }, HELD, true)).toMatchObject({ accountId: 1, counterId: 2 });
    expect(initialEntryChoice({ kind: "expense", accountId: 4, counterAccountId: 1, categoryId: null }, HELD, true)).toMatchObject({ accountId: 4 });
  });

  it("能轉的帳戶不到兩個_不能轉帳", () => {
    const next = entryChoiceReducer([{ id: 1, kind: "deposit" as const }, { id: 4, kind: "investment" as const, withHoldings: true }], CATEGORIES)(choice({ accountId: 1, counterId: 4 }), { type: "kind", kind: "transfer" });

    expect(cannotTransfer(next)).toBe(true);
  });
});

describe("記一筆的帳戶分兩層（站長選的做法一）：收支先選銀行帳戶或信用卡，轉帳只有銀行帳戶", () => {
  const ids = (accounts: readonly { id: number }[]) => accounts.map((account) => account.id);
  const lists = entryAccounts(ACCOUNTS);
  const reduceEntry = entryChoiceReducer(lists.transfer, CATEGORIES, lists);

  it("銀行帳戶只列存款、信用卡只列卡，證券帳戶都不列；轉帳的兩邊只有銀行帳戶", () => {
    expect(ids(lists.deposit)).toEqual([1, 2]);
    expect(ids(lists.credit)).toEqual([3, 5]);
    expect(ids(lists.transfer)).toEqual([1, 2]);
  });

  it("修改舊紀錄：原本的證券帳戶與信用卡照樣列（證券帳戶跟銀行帳戶放在一起），不然改不了舊資料", () => {
    const kept = entryAccounts(ACCOUNTS, [4, 3]);

    expect(ids(kept.deposit)).toEqual([1, 2, 4]);
    expect(ids(kept.credit)).toEqual([3, 5]);
    expect(ids(kept.transfer)).toEqual([1, 2, 4, 3]);
  });

  it("帳戶在哪一類：信用卡是信用卡，其他（含修改時留著的證券帳戶）是銀行帳戶", () => {
    const kept = entryAccounts(ACCOUNTS, [4]);

    expect(accountGroupOf(kept, 3)).toBe("credit");
    expect(accountGroupOf(kept, 1)).toBe("deposit");
    expect(accountGroupOf(kept, 4)).toBe("deposit");
  });

  it("換到信用卡：帳戶換成第一張卡；換回銀行帳戶：第一個銀行帳戶", () => {
    const card = reduceEntry(choice({ accountId: 2 }), { type: "group", group: "credit" });

    expect(card).toMatchObject({ accountId: 3 });
    expect(reduceEntry(card, { type: "group", group: "deposit" })).toMatchObject({ accountId: 1 });
  });

  it("選的帳戶已經在那一類：不動", () => {
    expect(reduceEntry(choice({ accountId: 5 }), { type: "group", group: "credit" })).toMatchObject({ accountId: 5 });
  });

  it("刷卡換成轉帳：兩邊都是銀行帳戶，不再排成繳卡費（繳卡費用已繳）；換回支出是銀行帳戶", () => {
    const transfer = reduceEntry(choice({ accountId: 3, counterId: 1 }), { type: "kind", kind: "transfer" });

    expect(transfer).toMatchObject({ kind: "transfer", accountId: 1, counterId: 2 });
    expect(reduceEntry(transfer, { type: "kind", kind: "expense" })).toMatchObject({ kind: "expense", accountId: 1 });
  });

  it("新的紀錄一開始是轉帳、帳戶是卡（例如記住的是卡）：兩邊換成銀行帳戶", () => {
    expect(initialEntryChoice({ kind: "transfer", accountId: 3, counterAccountId: 1, categoryId: null }, lists.transfer, true)).toMatchObject({ accountId: 1, counterId: 2 });
  });

  it("只有信用卡：轉帳選不到帳戶（不能送出），換回支出時帳戶回到卡", () => {
    const onlyCards = entryAccounts([ACCOUNTS[3]]);
    const reducer = entryChoiceReducer(onlyCards.transfer, CATEGORIES, onlyCards);
    const transfer = reducer(choice({ accountId: 3, counterId: undefined }), { type: "kind", kind: "transfer" });

    expect(cannotTransfer(transfer)).toBe(true);
    expect(reducer(transfer, { type: "kind", kind: "expense" })).toMatchObject({ kind: "expense", accountId: 3 });
  });
});
