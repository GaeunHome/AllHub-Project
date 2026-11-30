import { describe, expect, it } from "vitest";
import { accountRow, flowRow as flow } from "../../dev/fixtures";
import {
  accountBalances,
  accountStartDate,
  assetSummary,
  balanceAdjustment,
  balanceFromFigure,
  budgetRows,
  bySortOrder,
  creditCardStatuses,
  earliestFlowMonth,
  expenseSlices,
  monthTotals,
  movedStart,
  shownFigure,
  suggestAllocation,
  targetProgress,
  type AccountBalance,
  type AccountLike,
  type AllocationAccount,
  type CategoryLike,
  type CategoryMonthTotal,
} from "../ledger";

/** 台北時間當天中午建立 */
const createdOn = (date: string) => new Date(`${date}T04:00:00Z`);

let nextId = 1;
function account(overrides: Partial<AccountLike> = {}): AccountLike {
  const id = overrides.id ?? nextId++;
  return accountRow({ id, name: `帳戶${id}`, kind: "deposit", createdAt: createdOn("2026-01-10"), ...overrides });
}

const balanceOf = (balance: number, extra: Partial<AccountBalance> = {}): AccountBalance => ({ balance, cost: null, profit: null, owed: null, ...extra });
const balancesOf = (entries: [number, number][]) => new Map(entries.map(([id, balance]) => [id, balanceOf(balance)]));

describe("bySortOrder（共用的小工具）", () => {
  it("照排序值、同排序值再照 id_任何有這兩個欄位的資料都能用", () => {
    const rows = [
      { id: 3, sortOrder: 1, label: "c" },
      { id: 1, sortOrder: 1, label: "a" },
      { id: 2, sortOrder: 0, label: "b" },
    ];

    expect([...rows].sort(bySortOrder).map((row) => row.id)).toEqual([2, 1, 3]);
  });
});

describe("信用卡的數字（畫面上的未繳）與餘額的換算：全站同一套", () => {
  it("shownFigure_信用卡是 0 減餘額（未繳；負的是溢繳）、存款與投資就是餘額", () => {
    expect(shownFigure("credit", -1200)).toBe(1200);
    expect(shownFigure("credit", 300)).toBe(-300);
    expect(Object.is(shownFigure("credit", 0), 0)).toBe(true);
    expect(shownFigure("deposit", 5000)).toBe(5000);
    expect(shownFigure("deposit", -50)).toBe(-50);
    expect(shownFigure("investment", 89_200)).toBe(89_200);
  });

  it("balanceFromFigure_倒過來：信用卡的未繳換回負的餘額、溢繳換回正的", () => {
    expect(balanceFromFigure("credit", 1800)).toBe(-1800);
    expect(balanceFromFigure("credit", -300)).toBe(300);
    expect(Object.is(balanceFromFigure("credit", 0), 0)).toBe(true);
    expect(balanceFromFigure("deposit", 12_000)).toBe(12_000);
    expect(balanceFromFigure("investment", 95_000)).toBe(95_000);
  });

  it("balanceAdjustment_輸入的數字換成餘額再減掉目前的餘額", () => {
    expect(balanceAdjustment("deposit", 12_300, 12_000)).toBe(-300);
    expect(balanceAdjustment("investment", 90_000, 95_000)).toBe(5000);
    // 未繳從 1,000 變 1,800 再欠 800
    expect(balanceAdjustment("credit", -1000, 1800)).toBe(-800);
    expect(balanceAdjustment("credit", -1800, 0)).toBe(1800);
  });

  it("balanceAdjustment_溢繳的卡（餘額是正的）輸入 0 是把餘額調回 0；輸入一樣的負數沒有差額", () => {
    expect(balanceAdjustment("credit", 500, 0)).toBe(-500);
    expect(balanceAdjustment("credit", 500, -500)).toBe(0);
    expect(balanceAdjustment("credit", -200, -300)).toBe(500);
  });

  it("每個類型、每種餘額都換得回來", () => {
    for (const kind of ["deposit", "investment", "credit"] as const) {
      for (const balance of [-3500, 0, 1, 42_000]) {
        expect(balanceFromFigure(kind, shownFigure(kind, balance))).toBe(balance);
        expect(balanceAdjustment(kind, balance, shownFigure(kind, balance))).toBe(0);
      }
    }
  });
});

describe("accountStartDate（開始記帳的那天：起始餘額是那天的餘額）", () => {
  it("沒選開始記帳日的舊帳戶_建立帳戶的台北日期：UTC 10/13 16:30 是台北 10/14，15:59 還是 10/13", () => {
    expect(accountStartDate({ startDate: null, createdAt: new Date("2026-10-13T16:30:00Z") })).toBe("2026-10-14");
    expect(accountStartDate({ startDate: null, createdAt: new Date("2026-10-13T15:59:59Z") })).toBe("2026-10-13");
    expect(accountStartDate(account({ createdAt: createdOn("2026-10-14") }))).toBe("2026-10-14");
  });

  it("選了開始記帳日_就是那天，跟建立的時間無關（11/11 才建立、從 10/1 開始記帳）", () => {
    expect(accountStartDate({ startDate: "2026-10-01", createdAt: createdOn("2026-11-11") })).toBe("2026-10-01");
  });
});

describe("movedStart（補記比開始記帳日早的紀錄：開始記帳日移到那天，起始餘額回推，目前的餘額與成本不變）", () => {
  const OCT_14 = { startDate: "2026-10-14", createdAt: createdOn("2026-10-20") };
  const expense = (accountId: number, amount: number) => ({ kind: "expense" as const, accountId, counterAccountId: null, amount });
  const transfer = (accountId: number, counterAccountId: number, amount: number) => ({ kind: "transfer" as const, accountId, counterAccountId, amount });
  const balanceAfter = (target: AccountLike, flows: ReturnType<typeof flow>[]) => accountBalances([target], flows).get(target.id);

  it("起始 10,000、10/14 開始記帳，補記 10/11 的支出 500_起始變 10,500、從 10/11 開始；加上這筆後目前照舊 10,000", () => {
    const bank = account({ id: 1, openingBalance: 10_000, ...OCT_14 });

    const moved = movedStart(bank, "2026-10-11", [expense(1, 500)]);

    expect(moved).toEqual({ startDate: "2026-10-11", openingBalance: 10_500, openingCost: null });
    expect(balanceAfter({ ...bank, ...moved }, [flow(1, "2026-10", { expense: 500 })])?.balance).toBe(10_000);
  });

  it("日期就是開始記帳那天或更晚_不用動（null）；紀錄沒用到這個帳戶也不動", () => {
    const bank = account({ id: 1, openingBalance: 10_000, ...OCT_14 });

    expect(movedStart(bank, "2026-10-14", [expense(1, 500)])).toBeNull();
    expect(movedStart(bank, "2026-10-15", [expense(1, 500)])).toBeNull();
    expect(movedStart(bank, "2026-10-11", [expense(2, 500)])).toBeNull();
  });

  it("沒選開始記帳日的舊帳戶照建立的台北日期算（UTC 10/13 16:30 是台北 10/14）_10/13 的紀錄要往前", () => {
    const legacy = account({ id: 1, openingBalance: 2000, startDate: null, createdAt: new Date("2026-10-13T16:30:00Z") });

    expect(movedStart(legacy, "2026-10-13", [expense(1, 120)])).toEqual({ startDate: "2026-10-13", openingBalance: 2120, openingCost: null });
  });

  it("轉帳兩邊各算各的：轉出的起始加回 2,000，轉入的起始扣掉 2,000", () => {
    const from = account({ id: 1, openingBalance: 10_000, ...OCT_14 });
    const to = account({ id: 2, openingBalance: 3000, ...OCT_14 });
    const move = [transfer(1, 2, 2000)];

    expect(movedStart(from, "2026-10-10", move)?.openingBalance).toBe(12_000);
    expect(movedStart(to, "2026-10-10", move)?.openingBalance).toBe(1000);
  });

  it("信用卡的餘額是負的（起始未繳 3,000 存成 -3,000）：補記刷卡 500_起始變 -2,500（起始未繳 2,500）、目前未繳照舊 3,000；補記繳款 1,000_起始變 -4,000", () => {
    const card = account({ id: 1, kind: "credit", openingBalance: -3000, ...OCT_14 });

    const charged = movedStart(card, "2026-10-12", [expense(1, 500)]);
    expect(charged?.openingBalance).toBe(-2500);
    expect(balanceAfter({ ...card, ...charged }, [flow(1, "2026-10", { expense: 500 })])?.owed).toBe(3000);
    expect(movedStart(card, "2026-10-12", [transfer(9, 1, 1000)])?.openingBalance).toBe(-4000);
  });

  it("同一天好幾筆一起寫（發薪分配：收入 43,000、轉出 5,000）_合起來算一次：起始扣掉 38,000", () => {
    const bank = account({ id: 1, openingBalance: 50_000, ...OCT_14 });

    expect(movedStart(bank, "2026-10-05", [{ kind: "income", accountId: 1, counterAccountId: null, amount: 43_000 }, transfer(1, 2, 5000)])?.openingBalance).toBe(12_000);
  });

  it("證券帳戶（起始市值 20,000、起始成本 18,000）補記轉入 1,000_起始市值 19,000、起始成本 17,000，目前的市值與成本都不變", () => {
    const broker = account({ id: 1, kind: "investment", openingBalance: 20_000, openingCost: 18_000, ...OCT_14 });

    const moved = movedStart(broker, "2026-10-12", [transfer(2, 1, 1000)]);

    expect(moved).toEqual({ startDate: "2026-10-12", openingBalance: 19_000, openingCost: 17_000 });
    expect(balanceAfter({ ...broker, ...moved }, [flow(1, "2026-10", { transferIn: 1000 })])).toMatchObject({ balance: 20_000, cost: 18_000 });
  });

  it("證券帳戶沒填起始成本（跟市值一樣）、補記收入 300（例如股利）_起始成本寫成原本的 20,000，成本才不會跟著少 300", () => {
    const broker = account({ id: 1, kind: "investment", openingBalance: 20_000, openingCost: null, ...OCT_14 });

    const moved = movedStart(broker, "2026-10-12", [{ kind: "income", accountId: 1, counterAccountId: null, amount: 300 }]);

    expect(moved).toEqual({ startDate: "2026-10-12", openingBalance: 19_700, openingCost: 20_000 });
    expect(balanceAfter({ ...broker, ...moved }, [flow(1, "2026-10", { income: 300 })])).toMatchObject({ balance: 20_000, cost: 20_000 });
  });

  it("修改的是本來就在開始記帳日之前的舊紀錄（這條規則之前記的，已經算在目前餘額裡）_只把開始記帳日移過去，起始餘額不變", () => {
    const bank = account({ id: 1, openingBalance: 52_000, ...OCT_14 });

    expect(movedStart(bank, "2026-09-20", [expense(1, 350)], { ...expense(1, 350), date: "2026-09-20" })).toEqual({ startDate: "2026-09-20", openingBalance: 52_000, openingCost: null });
    expect(movedStart(bank, "2026-09-20", [expense(1, 350)], { ...expense(1, 350), date: "2026-10-15" })?.openingBalance).toBe(52_350);
  });
});

describe("accountBalances（餘額＝起始＋收入−支出−轉出＋轉入＋調整）", () => {
  it("存款_所有月份加總_沒有成本、賺賠與未繳", () => {
    const deposit = account({ id: 1, openingBalance: 10_000 });
    const flows = [flow(1, "2026-01", { income: 50_000, expense: 3000 }), flow(1, "2026-02", { transferOut: 20_000, adjust: -500 })];

    expect(accountBalances([deposit], flows).get(1)).toEqual({ balance: 36_500, cost: null, profit: null, owed: null });
  });

  it("投資_轉入加成本、轉出減成本_收入支出與調整只改餘額_賺賠是市值減成本", () => {
    const investment = account({ id: 2, kind: "investment", openingBalance: 80_000, openingCost: 75_000 });
    const flows = [flow(2, "2026-02", { transferIn: 10_000 }), flow(2, "2026-03", { transferOut: 5000, income: 300, expense: 100, adjust: 4000 })];

    expect(accountBalances([investment], flows).get(2)).toEqual({ balance: 89_200, cost: 80_000, profit: 9200, owed: null });
  });

  it("投資沒填成本_成本從起始市值算起", () => {
    const investment = account({ id: 3, kind: "investment", openingBalance: 50_000 });

    expect(accountBalances([investment], [flow(3, "2026-02", { transferIn: 1000, adjust: -2000 })]).get(3)).toEqual({ balance: 49_000, cost: 51_000, profit: -2000, owed: null });
  });

  it("信用卡_刷卡讓餘額更負_繳款（轉入）抵掉_未繳是負餘額的絕對值", () => {
    const card = account({ id: 4, kind: "credit", openingBalance: -3500 });
    const flows = [flow(4, "2026-02", { expense: 1200, transferIn: 3500 })];

    expect(accountBalances([card], flows).get(4)).toEqual({ balance: -1200, cost: null, profit: null, owed: 1200 });
  });

  it("信用卡繳多了（餘額是正的）_未繳是 0", () => {
    const card = account({ id: 5, kind: "credit" });

    expect(accountBalances([card], [flow(5, "2026-02", { transferIn: 100 })]).get(5)).toMatchObject({ balance: 100, owed: 0 });
  });

  it("每個帳戶都有一筆（沒有紀錄的是起始餘額）_清單外的帳戶的紀錄略過", () => {
    const balances = accountBalances([account({ id: 8, openingBalance: 300 }), account({ id: 9, active: false })], [flow(99, "2026-02", { income: 1 })]);

    expect([...balances.keys()]).toEqual([8, 9]);
    expect(balances.get(8)?.balance).toBe(300);
    expect(balances.get(9)?.balance).toBe(0);
  });
});

describe("assetSummary（總資產與信用卡未繳）", () => {
  it("只算啟用中的帳戶：資產是存款加投資（負的也算）_未繳是信用卡的合計_投資的賺賠是市值減成本", () => {
    const accounts = [
      account({ id: 1 }),
      account({ id: 2, kind: "investment" }),
      account({ id: 3, active: false }),
      account({ id: 4, kind: "credit" }),
      account({ id: 5, kind: "credit", active: false }),
      account({ id: 6 }),
      account({ id: 7, kind: "investment", active: false }),
    ];
    const balances = new Map<number, AccountBalance>([
      [1, balanceOf(36_500)],
      [2, balanceOf(89_200, { cost: 80_000, profit: 9200 })],
      [3, balanceOf(5000)],
      [4, balanceOf(-1200, { owed: 1200 })],
      [5, balanceOf(-999, { owed: 999 })],
      [6, balanceOf(-300)],
      [7, balanceOf(1000, { cost: 500, profit: 500 })],
    ]);

    expect(assetSummary(accounts, balances)).toEqual({ assets: 125_400, deposit: 36_200, investment: { value: 89_200, cost: 80_000, profit: 9200 } });
  });

  it("什麼都沒有_全部是 0", () => {
    expect(assetSummary([], new Map())).toEqual({ assets: 0, deposit: 0, investment: { value: 0, cost: 0, profit: 0 } });
  });

  it("有持股的投資帳戶用持股的市值與賺賠，不看帳上的餘額；沒有持股的照帳上的餘額（更新市值填的數字）", () => {
    const accounts = [account({ id: 1 }), account({ id: 2, kind: "investment" }), account({ id: 3, kind: "investment" })];
    const balances = new Map<number, AccountBalance>([
      [1, balanceOf(108_450)],
      [2, balanceOf(11_868, { cost: 11_868, profit: 0 })],
      [3, balanceOf(20_000, { cost: 18_000, profit: 2000 })],
    ]);
    const holdings = new Map([[2, { value: 53_644, cost: 47_400, profit: 6244 }]]);

    expect(assetSummary(accounts, balances, holdings)).toEqual({
      assets: 108_450 + 53_644 + 20_000,
      deposit: 108_450,
      investment: { value: 53_644 + 20_000, cost: 47_400 + 18_000, profit: 6244 + 2000 },
    });
  });
});

const totals: CategoryMonthTotal[] = [
  { categoryId: 1, kind: "income", month: "2026-10", amount: 43_000 },
  { categoryId: null, kind: "income", month: "2026-10", amount: 500 },
  { categoryId: 2, kind: "expense", month: "2026-10", amount: 1200 },
  { categoryId: 3, kind: "expense", month: "2026-10", amount: 300 },
  { categoryId: null, kind: "expense", month: "2026-10", amount: 300 },
  { categoryId: 99, kind: "expense", month: "2026-10", amount: 200 },
  { categoryId: 2, kind: "expense", month: "2026-09", amount: 999 },
];

describe("monthTotals（本月收入、支出、存下）", () => {
  it("只算那個月_含未分類_存下是收入減支出", () => {
    expect(monthTotals(totals, "2026-10")).toEqual({ income: 43_500, expense: 2000, saved: 41_500 });
  });

  it("支出比收入多_存下是負的", () => {
    expect(monthTotals(totals, "2026-09")).toEqual({ income: 0, expense: 999, saved: -999 });
  });

  it("沒有紀錄的月份_都是 0", () => {
    expect(monthTotals(totals, "2026-01")).toEqual({ income: 0, expense: 0, saved: 0 });
  });
});

const categories: CategoryLike[] = [
  { id: 1, name: "薪水", kind: "income", monthlyBudget: null },
  { id: 2, name: "餐飲", kind: "expense", monthlyBudget: 6000 },
  { id: 3, name: "交通", kind: "expense", monthlyBudget: 2000 },
  { id: 4, name: "訂閱", kind: "expense", monthlyBudget: 500 },
];

describe("expenseSlices（本月支出照分類）", () => {
  it("由大到小_未分類與找不到的分類合成一列「未分類」_沒花錢的分類不列_收入不算", () => {
    expect(expenseSlices(categories, totals, "2026-10")).toEqual([
      { key: "category:2", label: "餐飲", amount: 1200 },
      { key: "uncategorized", label: "未分類", amount: 500 },
      { key: "category:3", label: "交通", amount: 300 },
    ]);
  });

  it("金額一樣時照分類的順序_未分類排最後", () => {
    const tied: CategoryMonthTotal[] = [
      { categoryId: null, kind: "expense", month: "2026-10", amount: 100 },
      { categoryId: 3, kind: "expense", month: "2026-10", amount: 100 },
      { categoryId: 2, kind: "expense", month: "2026-10", amount: 100 },
    ];

    expect(expenseSlices(categories, tied, "2026-10").map((s) => s.key)).toEqual(["category:2", "category:3", "uncategorized"]);
  });

  it("那個月沒有支出_沒有任何一片", () => {
    expect(expenseSlices(categories, totals, "2026-01")).toEqual([]);
  });
});

describe("budgetRows（每月預算）", () => {
  const budgeted: CategoryLike[] = [
    ...categories,
    { id: 5, name: "娛樂", kind: "expense", monthlyBudget: null },
    { id: 6, name: "保險", kind: "expense", monthlyBudget: 3000 },
  ];
  const spent: CategoryMonthTotal[] = [
    { categoryId: 2, kind: "expense", month: "2026-10", amount: 4500 },
    { categoryId: 3, kind: "expense", month: "2026-10", amount: 1600 },
    { categoryId: 4, kind: "expense", month: "2026-10", amount: 600 },
    { categoryId: 5, kind: "expense", month: "2026-10", amount: 300 },
    { categoryId: 2, kind: "expense", month: "2026-09", amount: 99_999 },
  ];

  it("只列有預算的支出分類_照分類的順序_還沒花的也列_超支時百分比超過 100", () => {
    expect(budgetRows(budgeted, spent, "2026-10")).toEqual([
      { categoryId: 2, name: "餐飲", budget: 6000, spent: 4500, percent: 75 },
      { categoryId: 3, name: "交通", budget: 2000, spent: 1600, percent: 80 },
      { categoryId: 4, name: "訂閱", budget: 500, spent: 600, percent: 120 },
      { categoryId: 6, name: "保險", budget: 3000, spent: 0, percent: 0 },
    ]);
  });

  it("剛好花完是 100%_多 1 元是 100.1%", () => {
    const one: CategoryLike[] = [{ id: 7, name: "書", kind: "expense", monthlyBudget: 1000 }];
    const at = (amount: number) => budgetRows(one, [{ categoryId: 7, kind: "expense", month: "2026-10", amount }], "2026-10")[0];

    expect(at(1000)).toMatchObject({ percent: 100 });
    expect(at(1001)).toMatchObject({ percent: 100.1 });
  });

  it("百分比無條件捨去：7,999／10,000 是 79.9 不會進位成 80", () => {
    const one: CategoryLike[] = [{ id: 8, name: "書", kind: "expense", monthlyBudget: 10_000 }];

    expect(budgetRows(one, [{ categoryId: 8, kind: "expense", month: "2026-10", amount: 7999 }], "2026-10")[0]).toMatchObject({ percent: 79.9 });
  });
});

describe("targetProgress（目標金額）", () => {
  it("沒設目標_null", () => {
    expect(targetProgress(null, 5000)).toBeNull();
  });

  it("存到一部分", () => {
    expect(targetProgress(100_000, 25_000)).toEqual({ target: 100_000, percent: 25, reached: false });
  });

  it("剛好達標或超過_100%", () => {
    expect(targetProgress(100_000, 100_000)).toEqual({ target: 100_000, percent: 100, reached: true });
    expect(targetProgress(100_000, 130_000)).toEqual({ target: 100_000, percent: 100, reached: true });
  });

  it("差一點點_不會顯示成 100%", () => {
    expect(targetProgress(100_000, 99_999)).toMatchObject({ percent: 99.9, reached: false });
  });

  it("餘額是負的_0%", () => {
    expect(targetProgress(1000, -500)).toEqual({ target: 1000, percent: 0, reached: false });
  });
});

describe("creditCardStatuses（扣款帳戶繳完卡費還剩多少）", () => {
  const accounts = [
    account({ id: 1, name: "國泰", sortOrder: 0 }),
    account({ id: 2, kind: "credit", payFromAccountId: 1, sortOrder: 2 }),
    account({ id: 3, kind: "credit", payFromAccountId: 1, sortOrder: 1 }),
    account({ id: 4, kind: "credit", sortOrder: 3 }),
    account({ id: 5, kind: "credit", payFromAccountId: 1, active: false, sortOrder: 4 }),
  ];
  const balances = new Map<number, AccountBalance>([
    [1, balanceOf(5000)],
    [2, balanceOf(-3000, { owed: 3000 })],
    [3, balanceOf(-2500, { owed: 2500 })],
    [4, balanceOf(100, { owed: 0 })],
    [5, balanceOf(-999, { owed: 999 })],
  ]);

  it("啟用中的卡照順序_扣款帳戶繳完所有從它扣款的卡後還剩多少（5,000 − 3,000 − 2,500）_不夠就是 short", () => {
    expect(creditCardStatuses(accounts, balances)).toEqual([
      { accountId: 3, payFromRemaining: -500, short: true },
      { accountId: 2, payFromRemaining: -500, short: true },
      { accountId: 4, payFromRemaining: null, short: false },
    ]);
  });

  it("扣款帳戶夠扣_不是 short", () => {
    const enough = new Map(balances).set(1, balanceOf(10_000));

    expect(creditCardStatuses(accounts, enough)[0]).toEqual({ accountId: 3, payFromRemaining: 4500, short: false });
  });

  it("停用的卡還有未繳_不列出，也不算進扣款帳戶要繳的（停用的帳戶不算進總覽）", () => {
    const deposit = account({ id: 11, sortOrder: 0 });
    const closedCard = account({ id: 12, kind: "credit", payFromAccountId: 11, active: false, sortOrder: 1 });
    const card = account({ id: 13, kind: "credit", payFromAccountId: 11, sortOrder: 2 });
    const owing = new Map<number, AccountBalance>([
      [11, balanceOf(1000)],
      [12, balanceOf(-5000, { owed: 5000 })],
      [13, balanceOf(-600, { owed: 600 })],
    ]);

    expect(creditCardStatuses([deposit, closedCard, card], owing)).toEqual([{ accountId: 13, payFromRemaining: 400, short: false }]);
  });

  it("扣款帳戶不在餘額清單裡_繳完剩多少是 null、不算不夠扣", () => {
    const card = account({ id: 14, kind: "credit", payFromAccountId: 99 });

    expect(creditCardStatuses([card], new Map([[14, balanceOf(-800, { owed: 800 })]]))).toEqual([{ accountId: 14, payFromRemaining: null, short: false }]);
  });

  it("溢繳的卡（餘額是正的）_未繳是 0，不會讓扣款帳戶多出錢", () => {
    const deposit = account({ id: 15 });
    const overpaid = account({ id: 16, kind: "credit", payFromAccountId: 15 });

    expect(creditCardStatuses([deposit, overpaid], balancesOf([[15, 1000], [16, 300]]))[0]).toEqual({ accountId: 16, payFromRemaining: 1000, short: false });
  });

  it("有帳單時用本期還要繳的算扣款帳戶夠不夠（結帳後刷的下期才繳）：7,000 − 6,340", () => {
    const deposit = account({ id: 21 });
    const card = account({ id: 22, kind: "credit", payFromAccountId: 21 });
    const balances = new Map<number, AccountBalance>([
      [21, balanceOf(7000)],
      [22, balanceOf(-12_250, { owed: 12_250 })],
    ]);

    expect(creditCardStatuses([deposit, card], balances, new Map([[22, { remainingDue: 6340 }]]))).toEqual([{ accountId: 22, payFromRemaining: 660, short: false }]);
    expect(creditCardStatuses([deposit, card], balances)[0]).toEqual({ accountId: 22, payFromRemaining: -5250, short: true });
  });
});

describe("suggestAllocation（發薪分配的建議）", () => {
  const accounts = [
    account({ id: 1, name: "入帳", monthlyPlan: 5000, sortOrder: 0 }),
    account({ id: 2, monthlyPlan: 10_000, sortOrder: 1 }),
    account({ id: 3, monthlyPlan: 8000, targetAmount: 100_000, sortOrder: 2 }),
    account({ id: 4, kind: "investment", monthlyPlan: 3000, targetAmount: 50_000, sortOrder: 3 }),
    account({ id: 5, sortOrder: 4 }),
    account({ id: 6, kind: "credit", monthlyPlan: 500, sortOrder: 5 }),
    account({ id: 7, monthlyPlan: 1000, active: false, sortOrder: 6 }),
    account({ id: 8, monthlyPlan: 2000, targetAmount: 10_000, sortOrder: 7 }),
    account({ id: 9, monthlyPlan: 2000, targetAmount: 10_000, sortOrder: 8 }),
  ];
  const balances = balancesOf([
    [1, 0],
    [2, 0],
    [3, 95_000],
    [4, 60_000],
    [8, 9000],
    [9, 8000],
  ]);

  it("啟用中、不是信用卡也不是入帳帳戶、有每月規劃的帳戶照順序_有目標的最多分到目標_到了是 0_剩下的留在入帳帳戶", () => {
    expect(suggestAllocation(accounts, balances, 1, 43_000)).toEqual({
      lines: [
        { accountId: 2, suggested: 10_000, reason: "plan" },
        { accountId: 3, suggested: 5000, reason: "target-capped" },
        { accountId: 4, suggested: 0, reason: "target-reached" },
        { accountId: 8, suggested: 1000, reason: "target-capped" },
        { accountId: 9, suggested: 2000, reason: "plan" },
      ],
      remainder: 25_000,
    });
  });

  it("換一個入帳帳戶_原本的入帳帳戶也可以分到", () => {
    expect(suggestAllocation(accounts, balances, 2, 43_000).lines.map((line) => line.accountId)).toEqual([1, 3, 4, 8, 9]);
  });

  it("薪水不夠分_剩下的是負的", () => {
    expect(suggestAllocation(accounts, balances, 1, 10_000).remainder).toBe(-8000);
  });

  it("傳進來的順序不對_仍照設定的順序", () => {
    const shuffled = [account({ id: 21, monthlyPlan: 1, sortOrder: 2 }), account({ id: 22, monthlyPlan: 1, sortOrder: 0 })];

    expect(suggestAllocation(shuffled, new Map(), 99, 10).lines.map((line) => line.accountId)).toEqual([22, 21]);
  });

  it("有持股的投資帳戶不分配（市值照股價算，一般轉帳轉進去會從總資產消失）", () => {
    expect(suggestAllocation(accounts, balances, 1, 43_000, new Set([4])).lines.map((line) => line.accountId)).toEqual([2, 3, 8, 9]);
  });

  it("只需要分配用得到的欄位（瀏覽器的選項不必湊齊整個帳戶）", () => {
    const options: AllocationAccount[] = [
      { id: 31, kind: "deposit", active: true, monthlyPlan: 3000, targetAmount: 10_000, sortOrder: 0 },
      { id: 32, kind: "investment", active: true, monthlyPlan: 2000, targetAmount: null, sortOrder: 1 },
    ];

    expect(suggestAllocation(options, balancesOf([[31, 8000]]), 1, 43_000)).toEqual({
      lines: [
        { accountId: 31, suggested: 2000, reason: "target-capped" },
        { accountId: 32, suggested: 2000, reason: "plan" },
      ],
      remainder: 39_000,
    });
  });
});

describe("earliestFlowMonth（月份選單最早的月份）", () => {
  it("最早有紀錄的月份", () => {
    expect(earliestFlowMonth([flow(1, "2026-05", {}), flow(2, "2026-03", {}), flow(1, "2026-04", {})])).toBe("2026-03");
  });

  it("沒有紀錄_null", () => {
    expect(earliestFlowMonth([])).toBeNull();
  });
});
