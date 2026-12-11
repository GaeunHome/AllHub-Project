import { Fragment, createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { menuOf, outsideMenus } from "@/dev/more-menu-stub";
import { markup as render, textOf, valueOf } from "@/dev/test-helpers";
import { toasts } from "@/dev/toast-stub";
import type { BillDraft, HoldingView } from "../../../account-details";
import type { ChecklistRow, QuickActionsView } from "../../../overview-view";
import type { PendingEntry } from "../../../pending-view";

// 視窗與選單關著時不算繪內容 換掉才看得到裡面 其他照原本的實作
vi.mock("@/core/ui/dialog", { spy: true });
vi.mock("@/core/ui/action-button", { spy: true });
vi.mock("@/core/ui/more-menu", () => import("@/dev/more-menu-stub"));
// Server Action 換成假的 只看每個表單接到哪一個
vi.mock("../../../actions", () => ({ setupAction: vi.fn() }));
vi.mock("../../../actions-records", () => ({ addTransactionAction: vi.fn(), allocateSalaryAction: vi.fn(), updateBalanceAction: vi.fn() }));
vi.mock("../../../actions-recurring", () => ({ confirmOccurrenceAction: vi.fn(), skipOccurrenceAction: vi.fn() }));
vi.mock("../../../actions-investments", () => ({ buyHoldingAction: vi.fn(), createHoldingAction: vi.fn(), sellHoldingAction: vi.fn(), updateHoldingAction: vi.fn() }));
vi.mock("../../../actions-cards", () => ({ enterCardBillAction: vi.fn(), payCardAction: vi.fn() }));
// 成功的訊息看跳出什麼提示
vi.mock("@/core/ui/toast", () => import("@/dev/toast-stub"));

const dialog = await import("@/core/ui/dialog");
const { ActionButton } = await import("@/core/ui/action-button");
const actions = { ...(await import("../../../actions")), ...(await import("../../../actions-records")), ...(await import("../../../actions-recurring")), ...(await import("../../../actions-investments")), ...(await import("../../../actions-cards")) };
const { MonthChecklist } = await import("../month-checklist");
const { QuickActions, QuickActionBody } = await import("../quick-actions");
const { SetupChecklist } = await import("../setup-checklist");

const TODAY = "2026-10-15";
const formActions = () => vi.mocked(dialog.useDialogForm).mock.calls.map(([action]) => action);
const linkTo = (markup: string, text: string) => markup.match(new RegExp(`<a [^>]*href="([^"]*)"[^>]*>(?:(?!</a>).)*${text}`))?.[1]?.replace(/&amp;/g, "&");

const DEPOSITS = [
  { id: 1, name: "台銀", kind: "deposit" as const },
  { id: 2, name: "生活費帳戶", kind: "deposit" as const },
];

beforeEach(() => {
  vi.mocked(dialog.useDialogForm).mockClear();
  vi.mocked(ActionButton).mockClear();
  vi.mocked(dialog.Dialog).mockImplementation(({ children }) => createElement(Fragment, null, children));
});

describe("這個月要做的事", () => {
  const BILL: BillDraft = { cardId: 6, cardName: "國泰卡", estimate: 12480, statementDate: "2026-10-05", dueDate: "2026-10-27", payFromAccountId: 2 };
  const entryRow = (key: string, action: "bill" | "pay" | "confirm" | "allocate") => ({ key, action });
  const ENTRIES: Record<string, PendingEntry> = {
    bill: { row: entryRow("card:6:2026-10-05", "bill"), rule: null, bill: BILL },
    pay: { row: entryRow("card:7:2026-09-25", "pay"), rule: null, pay: { cardId: 7, cardName: "台新卡", amount: 3200, payFromAccountId: 2 } },
    confirm: {
      row: entryRow("recurring:3:2026-10", "confirm"),
      rule: { ruleId: 3, period: "2026-10" },
      confirm: { ruleId: 3, period: "2026-10", name: "電費", kind: "expense", amount: 1800, date: TODAY, where: [{ label: "帳戶", value: "生活費帳戶" }, { label: "分類", value: "帳單" }], notePlaceholder: "留空會寫「電費」", regularBuy: null },
    },
    allocate: { row: entryRow("recurring:1:2026-10", "allocate"), rule: { ruleId: 1, period: "2026-10" }, salary: { ruleId: 1, period: "2026-10", amount: 52000, accountId: 2, categoryId: null, date: "2026-10-10" } },
  };
  const row = (key: string, title: string, state: ChecklistRow["state"], entry: PendingEntry | null = null, badge: ChecklistRow["badge"] = null): ChecklistRow => ({ key, title, state, date: "10/5", note: null, amountText: "$1", badge, entry });
  const ROWS = [
    row("card:7:2026-09-25", "台新卡", "overdue", ENTRIES.pay, { label: "逾期 20 天", tone: "danger" }),
    row("card:6:2026-10-05", "國泰卡", "todo", ENTRIES.bill),
    row("recurring:1:2026-10", "薪水", "todo", ENTRIES.allocate),
    row("recurring:3:2026-10", "電費", "todo", ENTRIES.confirm),
    row("recurring:5:2026-10", "Netflix", "auto-done"),
    row("recurring:7:2026-10", "健身房", "skipped"),
    row("recurring:8:2026-10", "手機費", "auto"),
    row("recurring:9:2026-10", "保險", "done"),
  ];
  const list = (rows = ROWS) =>
    render(
      createElement(MonthChecklist, {
        rows,
        payFromAccounts: DEPOSITS,
        salaryAccounts: DEPOSITS.map((account) => ({ ...account, balance: 0, monthlyPlan: null, targetAmount: null, sortOrder: account.id })),
        categories: [{ id: 11, name: "餐飲", kind: "expense" }],
        today: TODAY,
      }),
    );

  it("要處理的列各有一顆按鈕（已繳、填帳單、入帳並分配、確認），逾期的有標籤；做完、略過、自動記帳的沒有按鈕", () => {
    const markup = list();
    const buttons = [...markup.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*class="btn-secondary btn-sm"/g)].map((m) => m[1]);

    expect(buttons).toEqual(["已繳：台新卡", "填帳單：國泰卡", "入帳並分配：薪水", "確認：電費"]);
    expect(textOf(markup)).toContain("逾期 20 天");
  });

  // 站長通過的盤後看盤樣稿 一件一列像帳本 日期欄只放月日 結帳這類字放在下面一行
  it("日期在最前面一欄，已結帳與狀態在名稱下面一行，各自一格不用符號串在一起", () => {
    const text = textOf(list([{ ...ROWS[1], date: "10/5 已結帳", note: "待填帳單" }]), { spaced: true });

    expect(text).toContain("10/5 國泰卡");
    expect(text).toContain("已結帳 待填帳單");
  });

  it("已繳、填帳單、入帳並分配、確認成功後那一列的按鈕會不見：關掉視窗，訊息用提示視窗", () => {
    list();
    const forms = vi.mocked(dialog.useDialogForm).mock.calls;

    expect(forms.map(([action]) => action)).toEqual([actions.payCardAction, expect.any(Function), actions.allocateSalaryAction, actions.confirmOccurrenceAction]);
    forms.forEach(([, onDone], i) => onDone(`訊息 ${i}`, {}));
    expect(toasts.map((toast) => [toast.tone, toast.title])).toEqual([
      ["success", "訊息 0"],
      ["success", "訊息 1"],
      ["success", "訊息 2"],
      ["success", "訊息 3"],
    ]);
  });

  it("還沒填帳單的卡打開的是填帳單（不是繳款），截止日先填好預設", async () => {
    const markup = list([ROWS[1]]);
    const [[submit]] = vi.mocked(dialog.useDialogForm).mock.calls;
    const filled = new FormData();
    filled.set("amount", "12480");

    expect(valueOf(markup, "dueDate")).toBe("2026-10-27");
    await submit({}, filled);
    expect(actions.enterCardBillAction).toHaveBeenCalledWith({}, filled);
  });

  it("固定收支的 ⋮：略過這一期先確認，送出規則與那一期，結果用提示視窗；修改打開每月固定頁的那一條；信用卡沒有 ⋮", () => {
    const markup = list();
    const skips = vi.mocked(ActionButton).mock.calls.map(([props]) => props);

    expect(skips.map((props) => props.fields)).toEqual([
      { ruleId: 1, period: "2026-10" },
      { ruleId: 3, period: "2026-10" },
    ]);
    expect(skips[0].confirmMessage).toContain("2026 年 10 月");
    expect(skips[0].action).toBe(actions.skipOccurrenceAction);
    expect(skips[0].successMessage).toContain("已略過「薪水」");
    expect([...markup.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(?:(?!<\/a>).)*修改/g)].map((m) => m[1])).toEqual(["/savings/recurring?edit=1", "/savings/recurring?edit=3"]);
  });
});

const holding = (id: number, symbol: string): HoldingView => ({
  id,
  symbol,
  name: `${symbol} 名稱`,
  shares: 1000,
  cost: 95000,
  closeCents: 10650,
  quoteDate: "2026-10-14",
  value: 106500,
  profit: 11500,
  profitPercent: 12.1,
  priced: true,
  settlementAccountId: 1,
});
const card = (id: number, name: string, needsBill: boolean) => ({
  id,
  name,
  status: needsBill ? ["結帳日 10/5", "待填帳單"] : ["截止日 10/20"],
  bill: { cardId: id, cardName: name, estimate: 7000, statementDate: "2026-10-05", dueDate: "2026-10-27", payFromAccountId: 2 },
  pay: { cardId: id, cardName: name, amount: 7000, payFromAccountId: 2 },
});
const VIEW: QuickActionsView = {
  entry: { accounts: DEPOSITS, categories: [{ id: 11, name: "餐飲", kind: "expense" }], today: TODAY },
  cards: [card(6, "國泰卡", true), card(7, "台新卡", false)],
  holdings: [{ holding: holding(1, "006208"), accountName: "臺銀證券" }],
  balances: [
    { id: 1, name: "台銀", kind: "deposit", balance: 8300 },
    { id: 2, name: "生活費帳戶", kind: "deposit", balance: 124000 },
  ],
  depositAccounts: DEPOSITS,
  categories: [{ id: 11, name: "餐飲", kind: "expense" }],
  hasInvestmentAccount: true,
  today: TODAY,
};
const body = (action: Parameters<typeof QuickActionBody>[0]["action"], view: Partial<QuickActionsView> = {}) => render(createElement(QuickActionBody, { action, view: { ...VIEW, ...view }, onDone: vi.fn(), onCancel: vi.fn() }));

describe("橫幅上的常用動作", () => {
  const SALARY_ACCOUNTS = [
    { id: 1, name: "台銀", kind: "deposit" as const, balance: 8300, monthlyPlan: null, targetAmount: null, sortOrder: 1 },
    { id: 6, name: "國泰卡", kind: "credit" as const, balance: -7000, monthlyPlan: null, targetAmount: null, sortOrder: 6 },
  ];
  const salary = { accounts: SALARY_ACCOUNTS, categories: [{ id: 21, name: "薪水", kind: "income" as const }], today: TODAY };
  // 只看按鈕 視窗的內容另外測
  const actionsOf = (props: Partial<Parameters<typeof QuickActions>[0]> = {}) => {
    vi.mocked(dialog.Dialog).mockImplementation(() => createElement(Fragment));
    return render(createElement(QuickActions, { view: VIEW, salary, ...props }));
  };
  const buttonsOf = (markup: string) => [...markup.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => ({ text: textOf(m[1]), dialog: m[0].includes('aria-haspopup="dialog"') }));

  // 站長同意的樣稿 原本的六顆收成三顆 功能一個都不少
  it("直接看得到的只有記一筆與轉帳（都打開視窗），其他收在「更多」：信用卡、買賣股票、更新餘額、薪水入帳並分配", () => {
    const markup = actionsOf();

    expect(buttonsOf(outsideMenus(markup))).toEqual([
      { text: "記一筆", dialog: true },
      { text: "轉帳", dialog: true },
    ]);
    expect(buttonsOf(menuOf(markup, "更多動作"))).toEqual([
      { text: "信用卡", dialog: true },
      { text: "買賣股票", dialog: true },
      { text: "更新餘額", dialog: true },
      { text: "薪水入帳並分配", dialog: true },
    ]);
  });

  it("只有信用卡（薪水沒有地方入帳）：更多裡沒有薪水入帳並分配", () => {
    const markup = actionsOf({ salary: { ...salary, accounts: [SALARY_ACCOUNTS[1]] } });

    expect(buttonsOf(menuOf(markup, "更多動作")).map((button) => button.text)).toEqual(["信用卡", "買賣股票", "更新餘額"]);
  });

  it("記一筆打開支出（收入在視窗裡切換），轉帳打開轉帳；記收入也一樣是記一筆", () => {
    for (const [action, label] of [
      ["expense", "支出"],
      ["income", "收入"],
      ["transfer", "轉帳"],
    ] as const) {
      expect(body(action)).toMatch(new RegExp(`<button[^>]*aria-pressed="true"[^>]*>${label}</button>`));
    }
    expect(formActions()).toEqual([actions.addTransactionAction, actions.addTransactionAction, actions.addTransactionAction]);
  });

  it("信用卡有兩張以上：先選哪一張，還沒有表單；每張卡的狀態分行寫", () => {
    const markup = body("card");

    expect(textOf(markup, { spaced: true })).toContain("國泰卡 結帳日 10/5 待填帳單");
    expect(textOf(markup)).toContain("台新卡");
    expect(formActions()).toEqual([]);
  });

  it("買賣股票要先選：哪個帳戶與目前幾股分行寫", () => {
    const second = { holding: holding(2, "0050"), accountName: "元大證券" };

    expect(textOf(body("trade", { holdings: [...VIEW.holdings, second] }), { spaced: true })).toContain("0050 0050 名稱 元大證券 目前 1,000 股");
  });

  // 使用者說刷卡好像都沒記到 以前這顆只有填帳單與繳卡費 刷卡要從記支出自己換帳戶
  it("信用卡只有一張時直接打開記刷卡：帳戶先選好這張卡、類型是支出，送出是記一筆；不管有沒有待填的帳單都一樣", () => {
    const entry = { ...VIEW.entry, accounts: [...DEPOSITS, { id: 6, name: "國泰卡", kind: "credit" as const }, { id: 7, name: "台新卡", kind: "credit" as const }] };

    for (const target of [card(6, "國泰卡", true), card(7, "台新卡", false)]) {
      vi.mocked(dialog.useDialogForm).mockClear();
      const markup = body("card", { entry, cards: [target] });

      expect(formActions()).toEqual([actions.addTransactionAction]);
      expect(markup.match(/<select[^>]*name="accountId"[^>]*>.*?<\/select>/)?.[0].match(/<option value="(\d+)" selected="">/)?.[1]).toBe(String(target.id));
      expect(markup).toMatch(/<button[^>]*aria-pressed="true"[^>]*>支出<\/button>/);
    }
  });

  it("信用卡的視窗可以切換記刷卡、填帳單、繳卡費；沒有銀行帳戶時不能繳卡費", () => {
    const segments = (markup: string) => [...(markup.match(/<div role="group" aria-label="要做什麼"[^>]*>(.*?)<\/div>/)?.[1] ?? "").matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => textOf(m[1]));

    expect(segments(body("card", { cards: [card(6, "國泰卡", true)] }))).toEqual(["記刷卡", "填帳單", "繳卡費"]);
    expect(segments(body("card", { cards: [card(6, "國泰卡", true)], depositAccounts: [] }))).toEqual(["記刷卡", "填帳單"]);
  });

  it("沒有可以選的對象：按鈕照樣在，視窗裡說明並連到新增的頁面", () => {
    expect(linkTo(body("card", { cards: [] }), "新增信用卡")).toBe("/savings/accounts?add=credit");
    expect(linkTo(body("trade", { holdings: [], hasInvestmentAccount: false }), "新增證券帳戶")).toBe("/savings/investments?add=investment");
    expect(linkTo(body("trade", { holdings: [] }), "前往投資")).toBe("/savings/investments");
    expect(linkTo(body("balance", { balances: [] }), "新增銀行帳戶")).toBe("/savings/accounts?add=deposit");
  });

  it("買賣股票只有一檔：直接打開買進，送出這一檔", () => {
    const markup = body("trade");

    expect(formActions()).toEqual([actions.buyHoldingAction]);
    expect(valueOf(markup, "holdingId")).toBe("1");
  });

  it("賣光的那一檔（0 股）只能買進，跟投資頁一樣不能選賣出", () => {
    const soldOut = body("trade", { holdings: [{ holding: { ...holding(1, "006208"), shares: 0 }, accountName: "臺銀證券" }] });

    expect(soldOut).not.toMatch(/<button[^>]*>賣出<\/button>/);
    expect(body("trade")).toMatch(/<button[^>]*>賣出<\/button>/);
  });

  it("更新餘額要先選帳戶；只有一個時直接打開，送出這個帳戶", () => {
    const picker = textOf(body("balance"));
    expect(picker).toContain("台銀");
    expect(picker).toContain("生活費帳戶");
    expect(formActions()).toEqual([]);

    const markup = body("balance", { balances: [{ id: 2, name: "生活費帳戶", kind: "deposit", balance: 124000 }] });
    expect(formActions()).toEqual([actions.updateBalanceAction]);
    expect(valueOf(markup, "accountId")).toBe("2");
  });
});

describe("開始設定", () => {
  const status = (done: string[]) => (["deposit", "credit", "investment", "salary", "recurring"] as const).map((step) => ({ step, done: done.includes(step) }));
  const setup = (done: string[], extra: { needsCategories?: boolean; required?: boolean } = {}) =>
    render(createElement(SetupChecklist, { view: { status: status(done), needsCategories: false, required: false, ...extra } }));

  it("五步照順序，還沒做的每一步連到對應頁面並打開新增的視窗；最上面寫已完成幾步", () => {
    const markup = setup(["deposit", "salary"]);

    expect(textOf(markup)).toContain("已完成 2/5");
    const stepLinks = [...markup.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((tag) => tag.includes("data-step-link"));
    expect(stepLinks.map((tag) => tag.match(/href="([^"]*)"/)?.[1].replace(/&amp;/g, "&"))).toEqual([
      "/savings/accounts?add=credit",
      "/savings/investments?add=investment",
      "/savings/recurring?add=other",
    ]);
  });

  it("還沒有帳戶時第一步是新增銀行帳戶，薪水連到每月固定頁的新增薪水", () => {
    const markup = setup([], { required: true });

    expect(linkTo(markup, "新增銀行帳戶")).toBe("/savings/accounts?add=deposit");
    expect(linkTo(markup, "設定薪水")).toBe("/savings/recurring?add=salary");
  });

  it("標題下面只寫已完成幾步，說明收進 i 圓圈", () => {
    const markup = setup(["deposit"]);
    const header = markup.split("</header>")[0];
    const lines = [...header.matchAll(/<p[^>]*>(.*?)<\/p>/g)].map((m) => textOf(m[1]));

    expect(lines).toEqual(["已完成 1/5"]);
    expect(header).toMatch(/role="tooltip"[^>]*>照著做一遍，之後每月照清單做/);
  });

  it("還沒有分類時，清單上面先有「開始使用」建預設分類", async () => {
    vi.mocked(actions.setupAction).mockResolvedValue({});
    setup([], { needsCategories: true, required: true });
    const [[props]] = vi.mocked(ActionButton).mock.calls;

    await props.action({}, new FormData());
    expect(actions.setupAction).toHaveBeenCalledOnce();
  });
});
