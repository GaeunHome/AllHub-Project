import { Fragment, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormState } from "@/core/ui/form-message";
import { fieldNames, inputOf, inputsOf, markup as render, selectedOption, selectOf, textOf } from "@/dev/test-helpers";
import { toasts } from "@/dev/toast-stub";
import type { EntryDraft } from "../options";

// 視窗關著時不算繪內容 換掉 Dialog 才看得到裡面 其他照原本的實作
vi.mock("@/core/ui/dialog", { spy: true });
// 成功的訊息看跳出什麼提示
vi.mock("@/core/ui/toast", () => import("@/dev/toast-stub"));
// 一個按鈕的表單 要拿到交給它的 action
vi.mock("@/core/ui/action-button", { spy: true });
// Server Action 換成假的 只看每個表單接到哪一個
vi.mock("../../../actions", () => ({ setupAction: vi.fn(), createAccountAction: vi.fn(), updateAccountAction: vi.fn(), createCategoryAction: vi.fn(), updateCategoryAction: vi.fn() }));
vi.mock("../../../actions-records", () => ({ addTransactionAction: vi.fn(), updateTransactionAction: vi.fn(), updateBalanceAction: vi.fn() }));
vi.mock("../../../actions-recurring", () => ({ createRecurringAction: vi.fn(), updateRecurringAction: vi.fn() }));

const dialog = await import("@/core/ui/dialog");
const { ActionButton } = await import("@/core/ui/action-button");
const actions = { ...(await import("../../../actions")), ...(await import("../../../actions-records")), ...(await import("../../../actions-recurring")) };
const { lastAccountPref } = await import("../../../last-used");
const { QuickAddButton } = await import("../quick-add");
const { EntryForm } = await import("../entry-form");
const { UpdateBalanceButton } = await import("../update-balance");
const { SetupButton } = await import("../setup-button");
const { AccountForm } = await import("../account-form");
const { CategoryForm } = await import("../category-form");
const { RecurringForm } = await import("../recurring-form");
const { TradeForm } = await import("../trade-form");

const TODAY = "2026-10-14";
const ACCOUNTS = [
  { id: 1, name: "國泰", kind: "deposit" as const },
  { id: 2, name: "郵局", kind: "deposit" as const },
  { id: 3, name: "國泰信用卡", kind: "credit" as const },
];
const CATEGORIES = [
  { id: 11, name: "餐飲", kind: "expense" as const },
  { id: 12, name: "交通", kind: "expense" as const },
  { id: 21, name: "薪水", kind: "income" as const },
];
const OPTIONS = { accounts: ACCOUNTS, categories: CATEGORIES, today: TODAY };
const done = { onDone: vi.fn(), onCancel: vi.fn() };

const formActions = () => vi.mocked(dialog.useDialogForm).mock.calls.map(([action]) => action);
/** 視窗表單送完後交給 onDone 的那一段 是 useDialogForm 的第二個參數 */
const formOnDone = (index = 0) => vi.mocked(dialog.useDialogForm).mock.calls[index][1];
const describedHint = (markup: string, name: string) => {
  const describedBy = inputOf(markup, name).match(/aria-describedby="([^"]+)"/)?.[1];
  return describedBy ? textOf(markup.match(new RegExp(`<p id="${describedBy}"[^>]*>([\\s\\S]*?)</p>`))?.[1] ?? "") : "";
};

beforeEach(() => {
  vi.mocked(dialog.useDialogForm).mockClear();
  vi.mocked(ActionButton).mockClear();
  done.onDone.mockClear();
  vi.mocked(dialog.Dialog).mockImplementation(({ children }) => createElement(Fragment, null, children));
  lastAccountPref.save(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("記一筆（快速記帳）", () => {
  it("還沒有任何帳戶_沒有地方可以記，按鈕不顯示", () => {
    expect(render(createElement(QuickAddButton, { ...OPTIONS, accounts: [] }))).toBe("");
  });

  it("視窗：支出／收入／轉帳的分段選擇（預設支出），金額是大的欄位、打開時先拿到焦點", () => {
    const markup = render(createElement(QuickAddButton, OPTIONS));

    expect(markup).toMatch(/role="group" aria-label="類型"/);
    expect(markup).toMatch(/aria-pressed="true"[^>]*>(?:<span[^>]*><\/span>)?支出<\/button>/);
    expect(inputOf(markup, "kind")).toContain('value="expense"');
    const amount = inputOf(markup, "amount");
    expect(amount).toContain("data-autofocus");
    expect(amount).toContain('inputMode="numeric"');
    expect(amount).toContain("text-2xl");
  });

  it("分類是點一下就選的膠囊：只列這個類型的分類，最後是預設選好的「未分類」", () => {
    const markup = render(createElement(QuickAddButton, OPTIONS));
    const chips = inputsOf(markup, "categoryId");

    expect(chips.map((chip) => chip.match(/value="([^"]*)"/)?.[1])).toEqual(["11", "12", ""]);
    expect(chips[2]).toContain("checked");
    expect(textOf(markup)).not.toContain("薪水");
  });

  it("收入：膠囊換成收入的分類", () => {
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, defaultKind: "income" }));

    expect(inputsOf(markup, "categoryId").map((chip) => chip.match(/value="([^"]*)"/)?.[1])).toEqual(["21", ""]);
  });

  it("帳戶預設帶入：從帳戶卡片打開的優先，其次是上次用的，都沒有就用第一個", () => {
    expect(selectedOption(render(createElement(QuickAddButton, OPTIONS)), "accountId")).toBe("國泰");

    lastAccountPref.save(2);
    expect(selectedOption(render(createElement(QuickAddButton, OPTIONS)), "accountId")).toBe("郵局");
    expect(selectedOption(render(createElement(QuickAddButton, { ...OPTIONS, accountId: 3 })), "accountId")).toBe("國泰信用卡");
  });

  it("上次用的帳戶已經停用（不在選項裡）_改用第一個", () => {
    lastAccountPref.save(99);

    expect(selectedOption(render(createElement(QuickAddButton, OPTIONS)), "accountId")).toBe("國泰");
  });

  it("日期預設今天、不能選未來；備註有字數上限", () => {
    const markup = render(createElement(QuickAddButton, OPTIONS));

    expect(inputOf(markup, "date")).toMatch(/type="date"/);
    expect(inputOf(markup, "date")).toContain(`value="${TODAY}"`);
    expect(inputOf(markup, "date")).toContain(`max="${TODAY}"`);
    expect(inputOf(markup, "date")).toContain('min="2000-01-01"');
    expect(inputOf(markup, "note")).toContain('maxLength="200"');
  });

  it("帳戶開始記帳之前的日期也能選（那些紀錄不算進餘額）：收支與轉帳的日期下限都只擋太早的年份", () => {
    const later = ACCOUNTS.map((account) => ({ ...account, startDate: "2026-10-02" }));

    expect(inputOf(render(createElement(QuickAddButton, { ...OPTIONS, accounts: later })), "date")).toContain('min="2000-01-01"');
    expect(inputOf(render(createElement(QuickAddButton, { ...OPTIONS, accounts: later, defaultKind: "transfer" })), "date")).toContain('min="2000-01-01"');
  });

  it("轉帳：沒有分類，改成「從」與「到」兩個帳戶，預設不會是同一個", () => {
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, defaultKind: "transfer" }));

    expect(inputsOf(markup, "categoryId")).toEqual([]);
    expect(selectedOption(markup, "accountId")).toBe("國泰");
    expect(selectedOption(markup, "counterAccountId")).toBe("郵局");
  });

  it("只有一個銀行帳戶時選轉帳_說明要兩個銀行帳戶（信用卡不算），送出鈕停用", () => {
    for (const accounts of [[ACCOUNTS[0]], [ACCOUNTS[0], ACCOUNTS[2]]]) {
      const markup = render(createElement(QuickAddButton, { ...OPTIONS, accounts, defaultKind: "transfer" }));

      expect(textOf(markup)).toContain("要有兩個以上的銀行帳戶才能轉帳");
      expect(markup).toMatch(/<button disabled="" class="btn-primary">/);
    }
  });

  it("記錄成功：關掉視窗，訊息用提示視窗，不留在總覽工具列或帳戶卡片那排按鈕裡", () => {
    const markup = render(createElement(QuickAddButton, OPTIONS));

    formOnDone()("已記錄：餐飲 $120（國泰）", {});

    expect(toasts).toEqual([{ tone: "success", title: "已記錄：餐飲 $120（國泰）" }]);
    expect(markup).not.toMatch(/role="status"/);
  });

  // 站長要的 轉帳就是銀行就好 繳卡費用已繳 以前從卡換成轉帳會排成存款轉到卡
  it("從信用卡的帳戶卡片打開、換成轉帳：兩邊都是銀行帳戶，卡不在選單裡", () => {
    const accounts = [...ACCOUNTS.slice(0, 2), { ...ACCOUNTS[2], payFromAccountId: 2 }];
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, accounts, accountId: 3, defaultKind: "transfer" }));

    expect(selectOf(markup, "accountId")).not.toContain("國泰信用卡");
    expect(selectOf(markup, "counterAccountId")).not.toContain("國泰信用卡");
    expect([selectedOption(markup, "accountId"), selectedOption(markup, "counterAccountId")]).toEqual(["國泰", "郵局"]);
  });

  it("記住這次用的帳戶（下次預設帶入）：只在記錄成功後，失敗時不記", async () => {
    render(createElement(EntryForm, { ...OPTIONS, action: actions.addTransactionAction, accountId: 2, remember: true, ...done }));
    const onDone = formOnDone();

    await dialog.dialogFormAction(async (): Promise<FormState> => ({ error: "金額至少 1 元" }), onDone)({}, new FormData());
    expect(lastAccountPref.read()).toBe(0);
    expect(done.onDone).not.toHaveBeenCalled();

    await dialog.dialogFormAction(async (): Promise<FormState> => ({ message: "已記錄：餐飲 $120（郵局）" }), onDone)({}, new FormData());
    expect(lastAccountPref.read()).toBe(2);
    expect(done.onDone).toHaveBeenCalledWith("已記錄：餐飲 $120（郵局）");
  });

  it("修改紀錄（不是快速記帳）_成功後也不改記住的帳戶", async () => {
    render(createElement(EntryForm, { ...OPTIONS, action: actions.updateTransactionAction, entry: { id: 70, kind: "expense", accountId: 2, counterAccountId: null, categoryId: 11, amount: 120, date: TODAY, note: null }, ...done }));

    await dialog.dialogFormAction(async (): Promise<FormState> => ({ message: "已儲存" }), formOnDone())({}, new FormData());

    expect(lastAccountPref.read()).toBe(0);
  });

  it("送到 addTransactionAction；帳戶卡片上的按鈕報讀器念得出是哪個帳戶（看得到的字也在名稱裡）", () => {
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, accountId: 2 }));

    expect(formActions()).toEqual([actions.addTransactionAction]);
    expect(markup).toMatch(/aria-label="記一筆：郵局"/);
  });
});

describe("修改紀錄（紀錄頁的視窗）", () => {
  const entry = { id: 70, kind: "income" as const, accountId: 2, counterAccountId: null, categoryId: 21, amount: 43000, date: "2026-10-05", note: "十月" };

  it("帶入原本的類型、金額、分類、帳戶、日期與備註，送出時帶著紀錄的 id；按鈕是「儲存」", () => {
    const markup = render(createElement(EntryForm, { ...OPTIONS, action: actions.updateTransactionAction, entry, ...done }));

    expect(markup).toMatch(/<input type="hidden" name="id" value="70"/);
    expect(inputOf(markup, "kind")).toContain('value="income"');
    expect(inputOf(markup, "amount")).toContain('value="43000"');
    expect(inputsOf(markup, "categoryId").find((chip) => chip.includes('value="21"'))).toContain("checked");
    expect(selectedOption(markup, "accountId")).toBe("郵局");
    expect(inputOf(markup, "date")).toContain('value="2026-10-05"');
    expect(inputOf(markup, "note")).toContain('value="十月"');
    expect(textOf(markup)).toContain("儲存");
    expect(formActions()).toEqual([actions.updateTransactionAction]);
  });

  it("原本的帳戶已經停用：選項裡標出來、預設選它，儲存時不會默默換掉", () => {
    const accounts = [...ACCOUNTS, { id: 9, name: "舊帳戶", kind: "deposit" as const, active: false }];

    const markup = render(createElement(EntryForm, { ...OPTIONS, accounts, action: actions.updateTransactionAction, entry: { ...entry, accountId: 9 }, ...done }));

    expect(selectedOption(markup, "accountId")).toBe("舊帳戶（已停用）");
  });
});

describe("記一筆的帳戶分兩層（站長選的做法一：收支先選銀行帳戶或信用卡，轉帳只有銀行帳戶，證券帳戶不列）", () => {
  // 卡排在最前面 預設照樣是銀行帳戶
  const MIXED = [
    { id: 3, name: "國泰信用卡", kind: "credit" as const },
    { id: 1, name: "國泰", kind: "deposit" as const },
    { id: 4, name: "臺銀證券", kind: "investment" as const },
    { id: 2, name: "郵局", kind: "deposit" as const },
    { id: 5, name: "玉山卡", kind: "credit" as const },
  ];
  const MIXED_OPTIONS = { ...OPTIONS, accounts: MIXED };
  const optionNames = (markup: string, name: string) => [...selectOf(markup, name).matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
  /** 帳戶上面的分段選擇 選到的標出來 */
  const accountGroups = (markup: string) =>
    [...(markup.match(/<div role="group" aria-label="帳戶類型"[^>]*>(.*?)<\/div>/)?.[1] ?? "").matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].map(
      (m) => `${textOf(m[2])}${m[1] === "true" ? "（選了）" : ""}`,
    );

  it("收支的帳戶上面是「銀行帳戶｜信用卡」，預設銀行帳戶，下拉只列銀行帳戶", () => {
    const markup = render(createElement(QuickAddButton, MIXED_OPTIONS));

    expect(accountGroups(markup)).toEqual(["銀行帳戶（選了）", "信用卡"]);
    expect(optionNames(markup, "accountId")).toEqual(["國泰", "郵局"]);
    expect(selectedOption(markup, "accountId")).toBe("國泰");
  });

  it("從信用卡打開（更多的信用卡、帳戶頁的「記一筆刷卡」）：在信用卡，下拉只列信用卡、選好那張", () => {
    const markup = render(createElement(QuickAddButton, { ...MIXED_OPTIONS, accountId: 5, label: "記一筆刷卡" }));

    expect(accountGroups(markup)).toEqual(["銀行帳戶", "信用卡（選了）"]);
    expect(optionNames(markup, "accountId")).toEqual(["國泰信用卡", "玉山卡"]);
    expect(selectedOption(markup, "accountId")).toBe("玉山卡");
  });

  it("從銀行帳戶的卡片打開：在銀行帳戶、選好那個帳戶", () => {
    const markup = render(createElement(QuickAddButton, { ...MIXED_OPTIONS, accountId: 2 }));

    expect(accountGroups(markup)).toEqual(["銀行帳戶（選了）", "信用卡"]);
    expect(selectedOption(markup, "accountId")).toBe("郵局");
  });

  it("記住上次的帳戶：上次刷卡，下次預設在信用卡、選好那張；記住的是證券帳戶（以前記的）時改用第一個銀行帳戶", () => {
    lastAccountPref.save(5);
    const card = render(createElement(QuickAddButton, MIXED_OPTIONS));
    expect(accountGroups(card)).toEqual(["銀行帳戶", "信用卡（選了）"]);
    expect(selectedOption(card, "accountId")).toBe("玉山卡");

    lastAccountPref.save(4);
    expect(selectedOption(render(createElement(QuickAddButton, MIXED_OPTIONS)), "accountId")).toBe("國泰");
  });

  it("沒有信用卡：不畫分段選擇，只有銀行帳戶的下拉", () => {
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, accounts: MIXED.filter((account) => account.kind !== "credit") }));

    expect(markup).not.toContain('aria-label="帳戶類型"');
    expect(optionNames(markup, "accountId")).toEqual(["國泰", "郵局"]);
  });

  it("只有信用卡（沒有銀行帳戶）：不畫分段選擇，下拉列信用卡；不能轉帳", () => {
    const accounts = MIXED.filter((account) => account.kind !== "deposit");
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, accounts }));

    expect(markup).not.toContain('aria-label="帳戶類型"');
    expect(optionNames(markup, "accountId")).toEqual(["國泰信用卡", "玉山卡"]);
    expect(textOf(render(createElement(QuickAddButton, { ...OPTIONS, accounts, defaultKind: "transfer" })))).toContain("要有兩個以上的銀行帳戶才能轉帳");
  });

  it("只有證券帳戶：收支沒有帳戶可以選，說明要先新增銀行帳戶或信用卡，送出鈕停用", () => {
    const markup = render(createElement(QuickAddButton, { ...OPTIONS, accounts: [MIXED[2]] }));

    expect(selectOf(markup, "accountId")).toBe("");
    expect(textOf(markup)).toContain("要有銀行帳戶或信用卡才能記收支");
    expect(markup).toMatch(/<button disabled="" class="btn-primary">/);
  });

  it("轉帳：「從」「到」都只列銀行帳戶（入金證券戶用買進、繳卡費用已繳），沒有銀行帳戶｜信用卡的分段選擇", () => {
    const markup = render(createElement(QuickAddButton, { ...MIXED_OPTIONS, defaultKind: "transfer" }));

    expect(markup).not.toContain('aria-label="帳戶類型"');
    expect(optionNames(markup, "accountId")).toEqual(["國泰", "郵局"]);
    expect(optionNames(markup, "counterAccountId")).toEqual(["國泰", "郵局"]);
  });

  describe("修改舊紀錄：原本的帳戶照樣在選單裡並選好，不然改不了舊資料", () => {
    const edit = (entry: Partial<EntryDraft>) =>
      render(createElement(EntryForm, { ...MIXED_OPTIONS, action: actions.updateTransactionAction, entry: { id: 70, kind: "expense", accountId: 1, counterAccountId: null, categoryId: null, amount: 120, date: TODAY, note: null, ...entry }, ...done }));

    it("記在證券帳戶的支出：跟銀行帳戶列在一起、選好；一般的紀錄照樣不列證券帳戶", () => {
      const markup = edit({ accountId: 4 });

      expect(accountGroups(markup)).toEqual(["銀行帳戶（選了）", "信用卡"]);
      expect(optionNames(markup, "accountId")).toEqual(["國泰", "臺銀證券", "郵局"]);
      expect(selectedOption(markup, "accountId")).toBe("臺銀證券");
      expect(optionNames(edit({ accountId: 1 }), "accountId")).toEqual(["國泰", "郵局"]);
    });

    it("信用卡的收入（例如退款）：在信用卡、選好那張卡", () => {
      const markup = edit({ kind: "income", accountId: 5 });

      expect(accountGroups(markup)).toEqual(["銀行帳戶", "信用卡（選了）"]);
      expect(selectedOption(markup, "accountId")).toBe("玉山卡");
    });

    it("以前用轉帳記的繳卡費（銀行到信用卡）、轉進證券帳戶、從卡轉出：兩邊原本的帳戶都在選單裡並選好", () => {
      const payCard = edit({ kind: "transfer", accountId: 2, counterAccountId: 3 });
      expect(optionNames(payCard, "counterAccountId")).toEqual(["國泰信用卡", "國泰", "郵局"]);
      expect([selectedOption(payCard, "accountId"), selectedOption(payCard, "counterAccountId")]).toEqual(["郵局", "國泰信用卡"]);

      const toBroker = edit({ kind: "transfer", accountId: 1, counterAccountId: 4 });
      expect([selectedOption(toBroker, "accountId"), selectedOption(toBroker, "counterAccountId")]).toEqual(["國泰", "臺銀證券"]);

      const fromCard = edit({ kind: "transfer", accountId: 3, counterAccountId: 1 });
      expect([selectedOption(fromCard, "accountId"), selectedOption(fromCard, "counterAccountId")]).toEqual(["國泰信用卡", "國泰"]);
    });
  });
});

describe("更新餘額", () => {
  it("存款：寫出記錄上的餘額，欄位問銀行 App 上的餘額，送到 updateBalanceAction（帶帳戶 id）", () => {
    const markup = render(createElement(UpdateBalanceButton, { account: { id: 1, name: "國泰", kind: "deposit", balance: 12000 } }));

    expect(textOf(markup)).toContain("記錄上的餘額$12,000");
    expect(textOf(markup)).toContain("銀行 App 上的餘額（元）");
    expect(markup).toMatch(/<input type="hidden" name="accountId" value="1"/);
    expect(inputOf(markup, "actual")).toContain("data-autofocus");
    expect(formActions()).toEqual([actions.updateBalanceAction]);
  });

  it("沒有持股的投資帳戶：按鈕是「更新市值」、問目前市值", () => {
    const investment = render(createElement(UpdateBalanceButton, { account: { id: 4, name: "元大證券", kind: "investment", balance: 80000 } }));
    expect(investment).toMatch(/aria-label="更新市值：元大證券"/);
    expect(textOf(investment)).toContain("銀行 App 上的目前市值（元）");
  });

  it("報讀器念得出是哪個帳戶", () => {
    const markup = render(createElement(UpdateBalanceButton, { account: { id: 1, name: "國泰", kind: "deposit", balance: 0 } }));

    expect(markup).toMatch(/aria-label="更新餘額：國泰"/);
  });

  it("更新成功：關掉視窗，訊息用提示視窗，不留在帳戶卡片那排按鈕裡", () => {
    render(createElement(UpdateBalanceButton, { account: { id: 1, name: "國泰", kind: "deposit", balance: 0 } }));

    formOnDone()("已更新「國泰」：調整 +$500", {});

    expect(toasts).toEqual([{ tone: "success", title: "已更新「國泰」：調整 +$500" }]);
  });

  it("存款：只收數字，手機跳數字鍵盤；說明寫在欄位下面", () => {
    const markup = render(createElement(UpdateBalanceButton, { account: { id: 1, name: "國泰", kind: "deposit", balance: 12000 } }));

    expect(inputOf(markup, "actual")).toContain('inputMode="numeric"');
    expect(describedHint(markup, "actual")).not.toBe("");
  });
});

describe("開始使用", () => {
  it("一個按鈕的表單，送到 setupAction：成功與失敗都由它用提示視窗顯示（卡片會被伺服器換掉，不用原生的提示）", () => {
    const markup = render(createElement(SetupButton));

    expect(markup).toMatch(/^<form/);
    expect(textOf(markup)).toContain("開始使用");
    expect(vi.mocked(ActionButton).mock.calls[0][0].action).toBe(actions.setupAction);
  });
});

describe("帳戶表單", () => {
  const payFromAccounts = [
    { id: 1, name: "國泰", active: true },
    { id: 2, name: "郵局", active: false },
    { id: 6, name: "台新", active: true },
    { id: 7, name: "舊戶頭", active: false },
  ];
  const card = {
    id: 3,
    name: "國泰信用卡",
    kind: "credit" as const,
    openingBalance: -3500,
    openingCost: null,
    monthlyPlan: null,
    targetAmount: null,
    statementDay: 5,
    payFromAccountId: 2,
    autopay: true,
    startDate: "2026-09-01",
  };

  it("新增：先選類型（預設存款），存款有用途、起始餘額、每月規劃與目標；送到 createAccountAction", () => {
    const markup = render(createElement(AccountForm, { payFromAccounts, today: TODAY, ...done }));

    expect(inputOf(markup, "kind")).toContain('value="deposit"');
    expect(fieldNames(markup)).toEqual(["kind", "label", "monthlyPlan", "name", "openingBalance", "startDate", "targetAmount"]);
    expect(inputOf(markup, "name")).toContain("data-autofocus");
    expect(formActions()).toEqual([actions.createAccountAction]);
  });

  it("帳戶頁的「新增銀行帳戶」「新增信用卡」：類型已經決定，不再讓人選，送出的就是那一種", () => {
    const deposit = render(createElement(AccountForm, { kind: "deposit", payFromAccounts, today: TODAY, ...done }));
    const credit = render(createElement(AccountForm, { kind: "credit", payFromAccounts, today: TODAY, ...done }));

    expect(deposit).not.toContain('aria-label="帳戶類型"');
    expect(inputOf(deposit, "kind")).toMatch(/type="hidden"[^>]*value="deposit"/);
    expect(inputOf(credit, "kind")).toMatch(/type="hidden"[^>]*value="credit"/);
    expect(fieldNames(credit)).toEqual(["autopay", "cardStyle", "kind", "name", "openingBalance", "payFromAccountId", "startDate", "statementDay"]);
  });

  it("用途是選填的文字，修改時帶入原本的；信用卡沒有用途", () => {
    const markup = render(createElement(AccountForm, { account: { ...card, id: 1, kind: "deposit", label: "生活費", openingBalance: 52000, statementDay: null, payFromAccountId: null, autopay: false }, payFromAccounts, today: TODAY, ...done }));

    expect(inputOf(markup, "label")).toContain('value="生活費"');
    expect(inputOf(markup, "label")).not.toContain("required");
    expect(inputOf(render(createElement(AccountForm, { account: card, payFromAccounts, today: TODAY, ...done })), "label")).toBe("");
  });

  it("信用卡的卡面顏色：六種顏色加「自動」（沒選時照建立的順序配色）；修改時選好原本的，沒選過的是自動", () => {
    const checked = (markup: string) => inputsOf(markup, "cardStyle").flatMap((input) => (input.includes("checked") ? [input.match(/value="([^"]*)"/)?.[1]] : []));
    const edit = render(createElement(AccountForm, { account: { ...card, cardStyle: "green" }, payFromAccounts, today: TODAY, ...done }));

    expect(inputsOf(edit, "cardStyle")).toHaveLength(7);
    expect(checked(edit)).toEqual(["green"]);
    expect(checked(render(createElement(AccountForm, { kind: "credit", payFromAccounts, today: TODAY, ...done })))).toEqual([""]);
  });

  it("隱私：只有自己取的名稱與金額，沒有帳號、卡號這類欄位（卡面顏色 cardStyle 不算），名稱的範例提醒不用填", () => {
    const deposit = render(createElement(AccountForm, { payFromAccounts, today: TODAY, ...done }));
    const credit = render(createElement(AccountForm, { account: card, payFromAccounts, today: TODAY, ...done }));

    expect([...fieldNames(deposit), ...fieldNames(credit)].join(" ")).not.toMatch(/number|card(?!Style)|holder|account(?!Id)/i);
    expect(inputOf(deposit, "name")).toContain("不用填帳號");
    expect(inputOf(credit, "name")).toContain("不用填卡號");
  });

  it("修改信用卡：類型不能改，未繳用正數帶入；結帳日、扣款帳戶（只列存款、不列停用的，原本選的停用了也留著）、自動扣繳與卡面顏色；沒有繳款截止日（填帳單時照帳單填）", () => {
    const markup = render(createElement(AccountForm, { account: card, payFromAccounts, today: TODAY, ...done }));

    expect(markup).toMatch(/<input type="hidden" name="id" value="3"/);
    expect(inputOf(markup, "kind")).toBe("");
    expect(textOf(markup)).toContain("信用卡帳戶（類型建立後不能改）");
    expect(inputOf(markup, "openingBalance")).toContain('value="3500"');
    expect(textOf(markup)).not.toContain("繳款截止日");
    expect(selectedOption(markup, "statementDay")).toBe("5 日");
    expect(selectedOption(markup, "payFromAccountId")).toBe("郵局（已停用）");
    expect(textOf(selectOf(markup, "payFromAccountId"))).toBe("未設定國泰郵局（已停用）台新");
    expect(inputOf(markup, "autopay")).toMatch(/type="checkbox"[^>]*checked=""/);
    expect(fieldNames(markup)).toEqual(["autopay", "cardStyle", "id", "name", "openingBalance", "payFromAccountId", "startDate", "statementDay"]);
    expect(formActions()).toEqual([actions.updateAccountAction]);
  });

  it("信用卡的結帳日可以不設；自動扣繳預設不勾", () => {
    const markup = render(createElement(AccountForm, { account: { ...card, statementDay: null, autopay: false }, payFromAccounts, today: TODAY, ...done }));

    expect(selectedOption(markup, "statementDay")).toBe("未設定");
    expect(inputOf(markup, "autopay")).not.toContain("checked");
  });

  it("新增信用卡：目前未繳可以填負數（溢繳），不限定數字鍵盤（iPhone 的數字鍵盤沒有負號），說明寫在欄位下面", () => {
    const markup = render(createElement(AccountForm, { payFromAccounts, today: TODAY, ...done }));
    const credit = render(createElement(AccountForm, { account: { ...card, openingBalance: 200 }, payFromAccounts, today: TODAY, ...done }));

    expect(inputOf(markup, "openingBalance")).toContain('inputMode="numeric"');
    expect(inputOf(credit, "openingBalance")).not.toContain("inputMode");
    expect(describedHint(credit, "openingBalance")).toContain("多繳（溢繳）時填負數");
  });

  it("修改溢繳的信用卡（起始餘額是正的）：起始未繳帶入負數，不會變成 0", () => {
    const markup = render(createElement(AccountForm, { account: { ...card, openingBalance: 200 }, payFromAccounts, today: TODAY, ...done }));

    expect(inputOf(markup, "openingBalance")).toContain('value="-200"');
  });

  it("開始記帳日（使用者要的：可以選過去，補記之前的支出）：新增時預設今天、不能選未來；修改時帶入原本的", () => {
    const create = render(createElement(AccountForm, { payFromAccounts, today: TODAY, ...done }));
    const edit = render(createElement(AccountForm, { account: card, payFromAccounts, today: TODAY, ...done }));

    expect(inputOf(create, "startDate")).toMatch(/type="date"/);
    expect(inputOf(create, "startDate")).toContain(`value="${TODAY}"`);
    expect(inputOf(create, "startDate")).toContain(`max="${TODAY}"`);
    expect(inputOf(edit, "startDate")).toContain('value="2026-09-01"');
    expect(inputOf(edit, "startDate")).toContain(`max="${TODAY}"`);
  });

  it("新增時開始記帳日是今天：金額寫目前的數字；修改時是開始記帳那天的數字（起始）", () => {
    expect(textOf(render(createElement(AccountForm, { kind: "investment", payFromAccounts, today: TODAY, ...done })))).toContain("目前市值（元）");
    expect(textOf(render(createElement(AccountForm, { account: card, payFromAccounts, today: TODAY, ...done })))).toContain("起始未繳（元）");
  });

  it("修改投資帳戶：有市值與成本（成本留空當成跟市值一樣）", () => {
    const markup = render(createElement(AccountForm, { account: { ...card, id: 4, kind: "investment", openingBalance: 80000, openingCost: 60000, statementDay: null, payFromAccountId: null, autopay: false }, payFromAccounts, today: TODAY, ...done }));

    expect(inputOf(markup, "openingBalance")).toContain('value="80000"');
    expect(inputOf(markup, "openingCost")).toContain('value="60000"');
    expect(textOf(markup)).toContain("起始市值（元）");
  });
});

describe("分類表單", () => {
  const FOOD = { id: 11, name: "餐飲", kind: "expense" as const, monthlyBudget: 6000, icon: "utensils" };
  const iconRadios = (markup: string) => inputsOf(markup, "icon");

  it("不用選顏色：新增與修改都不送顏色（新增時伺服器自己給，修改不動）", () => {
    for (const category of [undefined, FOOD]) expect(fieldNames(render(createElement(CategoryForm, { category, defaultKind: "expense", ...done })))).not.toContain("color");
  });

  it("圖示是一格一格的選擇器：每一格報讀器念得出中文名稱；修改時選好原本的圖示，送出 icon", () => {
    const radios = iconRadios(render(createElement(CategoryForm, { category: FOOD, defaultKind: "expense", ...done })));

    expect(radios.length).toBeGreaterThan(1);
    for (const radio of radios) expect(radio).toMatch(/type="radio"[^>]*aria-label="[一-鿿]+"/);
    expect(radios.filter((radio) => radio.includes('checked=""'))).toEqual([expect.stringContaining('value="utensils"')]);
  });

  it("沒有圖示的分類（或存了認不得的）_一格都不選，不送 icon，畫面用預設的圖示", () => {
    for (const icon of [null, "not-an-icon"]) {
      const markup = render(createElement(CategoryForm, { category: { ...FOOD, icon }, defaultKind: "expense", ...done }));

      expect(iconRadios(markup).some((radio) => radio.includes('checked=""'))).toBe(false);
    }
  });

  it("新增分類：類型預設是設定頁正在看的那一類；支出有每月預算，收入沒有", () => {
    const expense = render(createElement(CategoryForm, { defaultKind: "expense", ...done }));
    const income = render(createElement(CategoryForm, { defaultKind: "income", ...done }));

    expect(inputOf(expense, "kind")).toContain('value="expense"');
    expect(inputOf(expense, "monthlyBudget")).not.toBe("");
    expect(inputOf(income, "kind")).toContain('value="income"');
    expect(inputOf(income, "monthlyBudget")).toBe("");
    expect(formActions()).toEqual([actions.createCategoryAction, actions.createCategoryAction]);
  });

  it("修改分類：類型不能改，預算帶入", () => {
    const markup = render(createElement(CategoryForm, { category: { id: 11, name: "餐飲", kind: "expense", monthlyBudget: 6000, icon: null }, defaultKind: "expense", ...done }));

    expect(inputOf(markup, "kind")).toBe("");
    expect(inputOf(markup, "monthlyBudget")).toContain('value="6000"');
    expect(formActions()).toEqual([actions.updateCategoryAction]);
  });
});

describe("固定收支表單", () => {
  const HOLDINGS = [
    { id: 50, symbol: "006208", name: "富邦台灣50", accountId: 4, accountName: "臺銀證券", active: true },
    { id: 51, symbol: "0050", name: "元大台灣50", accountId: 4, accountName: "臺銀證券", active: true },
  ];
  const FORM = { ...OPTIONS, holdings: HOLDINGS, ...done };
  const ADD = { ...FORM, preset: "other" as const };
  const rule = {
    id: 30,
    kind: "expense" as const,
    name: "月票",
    subscription: false,
    accountId: 1,
    counterAccountId: null,
    categoryId: 12,
    amount: 1280,
    dayOfMonth: 20,
    intervalMonths: 1,
    startMonth: null,
    holidayRule: "after" as const,
    mode: "auto" as const,
    holdingId: null,
    allocate: false,
    note: "舊備註",
    active: true,
    lastPostedMonth: "2026-10-01",
    createdAt: "2026-09-01T02:00:00.000Z",
  };
  const typeOptions = (markup: string) => [...(markup.match(/<div role="group" aria-label="類型"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "").matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
  const nextLine = (markup: string) => markup.match(/<p aria-live="polite"[^>]*>([^<]*)<\/p>/)?.[1];
  const optionsOf = (select: string) => [...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);
  const hidden = (markup: string, name: string) => markup.match(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"`))?.[1];

  it("新增：預設支出；每月一次、日期預設今天；沒有記帳方式這一欄（一般的到期一律自動記帳，站長的決定）", () => {
    const markup = render(createElement(RecurringForm, ADD));

    expect(hidden(markup, "kind")).toBe("expense");
    expect(selectedOption(markup, "intervalMonths")).toBe("每月");
    expect(selectedOption(markup, "dayOfMonth")).toBe("14 日");
    expect(fieldNames(markup)).toEqual(["accountId", "amount", "categoryId", "dayOfMonth", "holidayRule", "intervalMonths", "kind", "name", "subscription"]);
    expect(textOf(markup)).not.toContain("記帳方式");
    expect(formActions()).toEqual([actions.createRecurringAction]);
  });

  it("新增：下一期以伺服器給的台北今天為準，不看裝置的時鐘（裝置已經是隔天也一樣）", () => {
    vi.useFakeTimers({ now: new Date("2026-10-15T04:00:00Z"), toFake: ["Date"] });

    // 新的規則還沒有任何一期 寫第一期 不寫待處理
    expect(nextLine(render(createElement(RecurringForm, ADD)))).toBe("第一期 10/14");
  });

  it("下一期的那一行緊接在日期與遇假日下面，改了馬上念出新的日子（aria-live）", () => {
    const markup = render(createElement(RecurringForm, ADD));
    const order = [markup.indexOf('name="holidayRule"'), markup.indexOf('<p aria-live="polite"'), markup.indexOf('name="subscription"')];

    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((index) => index >= 0)).toBe(true);
  });

  it("修改：帶入原本的名稱、金額、日期與遇假日；表單沒有備註欄位，原本的備註原樣送回", () => {
    const markup = render(createElement(RecurringForm, { ...FORM, rule }));

    expect(markup).toMatch(/<input type="hidden" name="id" value="30"/);
    expect(inputOf(markup, "name")).toContain('value="月票"');
    expect(inputOf(markup, "amount")).toContain('value="1280"');
    expect(selectedOption(markup, "dayOfMonth")).toBe("20 日");
    expect(selectedOption(markup, "holidayRule")).toBe("延後到下一個工作日");
    expect(hidden(markup, "note")).toBe("舊備註");
    expect(markup).not.toMatch(/<input(?![^>]*type="hidden")[^>]*name="note"/);
    // 10 月已經處理過 下一期是 11 月 20 日 週五照常上班
    expect(nextLine(markup)).toBe("下一期 11/20");
    expect(formActions()).toEqual([actions.updateRecurringAction]);
  });

  it("每月的沒有「從哪個月開始」；間隔不是每月才問，選項從這個月起一年，原本的月份在範圍外也列出來", () => {
    expect(selectOf(render(createElement(RecurringForm, { ...FORM, rule })), "startMonth")).toBe("");

    const markup = render(createElement(RecurringForm, { ...FORM, rule: { ...rule, intervalMonths: 2, startMonth: "2026-09-01", lastPostedMonth: "2026-09-01" } }));
    const months = optionsOf(selectOf(markup, "startMonth"));

    expect(selectedOption(markup, "intervalMonths")).toBe("每 2 個月");
    expect(selectedOption(markup, "startMonth")).toBe("2026 年 9 月");
    expect(months).toHaveLength(13);
    expect([months[1], months.at(-1)]).toEqual(["2026 年 10 月", "2027 年 9 月"]);
    // 9 月處理過 每 2 個月一期 下一期在 11 月
    expect(nextLine(markup)).toBe("下一期 11/20");
  });

  // 人事總處 2026 年辦公日曆表 10 月 10 日是週六 10 月 9 日週五放假 10 月 12 日週一上班
  it.each([
    ["none", "下一期 10/10"],
    ["before", "下一期 10/8，10/10 遇假日提前"],
    ["after", "下一期 10/12，10/10 遇假日延後"],
  ] as const)("遇假日 %s：下一期照辦公日曆調整，寫出原本的日子", (holidayRule, expected) => {
    const markup = render(createElement(RecurringForm, { ...FORM, today: "2026-10-01", rule: { ...rule, dayOfMonth: 10, holidayRule, lastPostedMonth: "2026-09-01" } }));

    expect(nextLine(markup)).toBe(expected);
  });

  it("以前記在其他固定收支的 Netflix 打勾就變成訂閱；新增訂閱時先勾好，也沒有記帳方式這一欄", () => {
    const checkbox = (markup: string) => markup.match(/<input[^>]*name="subscription"[^>]*>/)?.[0];

    expect(checkbox(render(createElement(RecurringForm, { ...FORM, rule })))).not.toContain("checked");
    expect(checkbox(render(createElement(RecurringForm, { ...FORM, rule: { ...rule, subscription: true } })))).toContain("checked");

    const added = render(createElement(RecurringForm, { ...FORM, rule: undefined, preset: "subscription" }));
    expect(checkbox(added)).toContain("checked");
    expect(fieldNames(added)).not.toContain("mode");
  });

  it("定期定額：扣款帳戶只列存款帳戶、哪一檔從持股選，轉入是那一檔所在的投資帳戶；沒有記帳方式這一欄（伺服器一律存成要確認）", () => {
    const markup = render(createElement(RecurringForm, { ...FORM, rule: { ...rule, kind: "transfer", name: null, accountId: 2, counterAccountId: 4, categoryId: null, holdingId: 51, amount: 3000 } }));

    expect(hidden(markup, "kind")).toBe("transfer");
    expect(optionsOf(selectOf(markup, "accountId"))).toEqual(["國泰", "郵局"]);
    expect(selectedOption(markup, "accountId")).toBe("郵局");
    expect(selectedOption(markup, "holdingId")).toBe("0050 元大台灣50");
    expect(hidden(markup, "counterAccountId")).toBe("4");
    expect(inputsOf(markup, "categoryId")).toEqual([]);
    expect(fieldNames(markup)).not.toContain("mode");
    expect(textOf(markup)).toContain("約定金額（元）");
  });

  it("修改薪水：還是薪水（不用選類型、照樣送出薪水），沒有記帳方式這一欄；支出沒有薪水", () => {
    const salary = render(createElement(RecurringForm, { ...FORM, rule: { ...rule, kind: "income", name: "薪水", categoryId: 21, allocate: true, holidayRule: "before" } }));

    expect(typeOptions(salary)).toEqual([]);
    expect(hidden(salary, "kind")).toBe("income");
    expect(hidden(salary, "allocate")).toBe("on");
    expect(fieldNames(salary)).not.toContain("mode");
    expect(inputOf(render(createElement(RecurringForm, { ...FORM, rule })), "allocate")).toBe("");
  });

  describe("每月固定頁的三區各自新增（?add=salary|regular-buy|other）", () => {
    it("薪水：不用選類型；收入、先選好薪水分類；遇假日提前（勞動部：發薪日遇假日可以提前，不能延後）", () => {
      const markup = render(createElement(RecurringForm, { ...FORM, preset: "salary" }));

      expect(typeOptions(markup)).toEqual([]);
      expect(hidden(markup, "kind")).toBe("income");
      expect(hidden(markup, "allocate")).toBe("on");
      expect(inputsOf(markup, "categoryId").find((radio) => radio.includes('checked=""'))).toContain('value="21"');
      expect(selectedOption(markup, "holidayRule")).toBe("提前到前一個工作日");
    });

    it("薪水的入帳帳戶不列信用卡（伺服器不收）", () => {
      expect(optionsOf(selectOf(render(createElement(RecurringForm, { ...FORM, preset: "salary" })), "accountId"))).toEqual(["國泰", "郵局"]);
    });

    it("定期定額：不用選類型；扣款帳戶與哪一檔；遇假日一律順延到下一個營業日，不給選（台股休市不成交）", () => {
      const markup = render(createElement(RecurringForm, { ...FORM, preset: "regular-buy" }));

      expect(typeOptions(markup)).toEqual([]);
      expect(hidden(markup, "kind")).toBe("transfer");
      expect(selectOf(markup, "holdingId")).not.toBe("");
      expect(selectedOption(markup, "holdingId")).toBe("006208 富邦台灣50");
      expect(selectOf(markup, "holidayRule")).toBe("");
      expect(hidden(markup, "holidayRule")).toBe("after");
      expect(textOf(markup)).toContain("遇假日順延到下一個營業日");
    });

    it("其他：支出、收入、轉帳（薪水與定期定額在自己那一區），收入沒有「這是薪水」", () => {
      expect(typeOptions(render(createElement(RecurringForm, { ...FORM, preset: "other" })))).toEqual(["支出", "收入", "轉帳"]);
      expect(inputOf(render(createElement(RecurringForm, { ...FORM, rule: { ...rule, kind: "income", categoryId: 21 } })), "allocate")).toBe("");
    });

    it("還沒有持股時選定期定額_說明先到投資頁新增那一檔，送出鈕停用", () => {
      const markup = render(createElement(RecurringForm, { ...FORM, holdings: [], preset: "regular-buy" }));

      expect(markup).toMatch(/<a [^>]*href="\/savings\/investments"/);
      expect(markup).toMatch(/<button disabled=""[^>]*class="btn-primary"/);
    });
  });

  it("薪水到期了還沒確認：那一期在總覽的這個月要做的事，寫「待確認」不寫成下一期；一般的到期自動記，寫下一期", () => {
    const salary = { ...rule, kind: "income" as const, name: "薪水", categoryId: 21, allocate: true, dayOfMonth: 5, holidayRule: "none" as const, lastPostedMonth: "2026-09-01" };

    expect(nextLine(render(createElement(RecurringForm, { ...FORM, rule: salary })))).toBe("待確認 10/5");
    expect(nextLine(render(createElement(RecurringForm, { ...FORM, rule: { ...rule, dayOfMonth: 5, holidayRule: "none", lastPostedMonth: "2026-09-01" } })))).toBe("下一期 10/5");
  });

  it("停用的不寫下一期", () => {
    expect(nextLine(render(createElement(RecurringForm, { ...FORM, rule: { ...rule, active: false } })))).toBe("已停用：恢復後才會記帳");
  });
});

describe("視窗裡的表單不用 <form action>", () => {
  it("給 <form> 的是 onSubmit（React 的 <form action> 送完一定清空欄位，失敗時打的字會不見）", () => {
    const forms = [
      render(createElement(EntryForm, { ...OPTIONS, action: actions.addTransactionAction, ...done })),
      render(createElement(UpdateBalanceButton, { account: { id: 1, name: "國泰", kind: "deposit", balance: 0 } })),
      render(createElement(AccountForm, { payFromAccounts: [], today: TODAY, ...done })),
      render(createElement(CategoryForm, { defaultKind: "expense", ...done })),
      render(createElement(RecurringForm, { ...OPTIONS, holdings: [], preset: "other", ...done })),
      render(createElement(TradeForm, { record: { id: 80, accountId: 1, counterAccountId: 4, amount: 1000, date: TODAY, settleDate: null, shares: 5, note: null }, today: TODAY, ...done })),
    ];

    for (const markup of forms) expect(markup).toMatch(/<form(?![^>]*action=)[^>]*>/);
  });
});
