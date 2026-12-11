import { describe, expect, it } from "vitest";
import { accountRow, checklistItem as item, dayFlowRow, flowRow as flow } from "../../dev/fixtures";
import type { HoldingLike } from "../../lib/holdings";
import type { CategoryLike, CategoryMonthTotal } from "../../lib/ledger";
import type { Quote } from "../../lib/quotes";
import { accountsState, type AccountsInput, type OverviewAccount } from "../accounts-state";
import { expenseRows } from "../expense-rows";
import { accountTiles, categoryBars, checklistRows, checklistSummary, heroView, holdingRows, monthView, quickActionsView, urgentRows, type ChecklistRow } from "../overview-view";
import type { PendingEntry } from "../pending-view";

const CREATED = new Date("2026-01-05T02:00:00Z");
const TODAY = "2026-10-15";

const account = (fixture: Pick<OverviewAccount, "id" | "name" | "kind"> & Partial<OverviewAccount>): OverviewAccount => accountRow({ createdAt: CREATED, ...fixture });

const ACCOUNTS = [
  account({ id: 1, name: "台銀", kind: "deposit", openingBalance: 8300 }),
  account({ id: 2, name: "生活費帳戶", kind: "deposit", openingBalance: 86000 }),
  account({ id: 4, name: "臺銀證券", kind: "investment", openingBalance: 100000, openingCost: 100000 }),
  account({ id: 5, name: "元大證券", kind: "investment", openingBalance: 50000, openingCost: 45000 }),
  account({ id: 6, name: "國泰卡", kind: "credit", statementDay: 5, payFromAccountId: 2 }),
  account({ id: 7, name: "台新卡", kind: "credit", openingBalance: -3000, payFromAccountId: 2 }),
  account({ id: 8, name: "舊帳戶", kind: "deposit", openingBalance: 9000, active: false }),
  account({ id: 9, name: "舊證券", kind: "investment", openingBalance: 7000, active: false }),
  account({ id: 10, name: "停卡", kind: "credit", openingBalance: -800, active: false }),
];
const FLOWS = [flow(2, "2026-10", { income: 43000, expense: 5000 }), flow(6, "2026-09", { expense: 12480 }), flow(6, "2026-10", { expense: 7000 })];
const holding = (id: number, symbol: string, shares: number, cost: number): HoldingLike => ({ id, accountId: 4, symbol, name: `${symbol} 名稱`, shares, cost, sortOrder: id });
const quote = (symbol: string, closeCents: number): Quote => ({ symbol, name: symbol, closeCents, date: "2026-10-14", market: "twse" });

const input = (overrides: Partial<AccountsInput> = {}): AccountsInput => ({
  accounts: ACCOUNTS,
  flows: FLOWS,
  holdings: [holding(1, "0050", 100, 18000), holding(2, "006208", 1000, 95000)],
  quotes: [quote("006208", 10650), quote("0050", 19500)],
  cardFlows: [dayFlowRow(6, "2026-09-20", { expense: 12480 }), dayFlowRow(6, "2026-10-10", { expense: 7000 })],
  cardBills: [],
  today: TODAY,
  ...overrides,
});
const heroOf = (overrides: Partial<AccountsInput> = {}, extras: Parameters<typeof heroView>[2] = {}) => {
  const data = input(overrides);
  return heroView(data, accountsState(data), extras);
};

describe("總資產大卡（合計的算法在 lib/ledger 的 assetSummary）", () => {
  it("有持股的寫收盤日期；股價讀不到時標成讀不到、沒有收盤日期", () => {
    expect(heroOf().investment).toMatchObject({ priced: true, quoteDate: "2026-10-14" });
    expect(heroOf({ quotes: null }).investment).toMatchObject({ priced: false, quoteDate: null });
  });

  // 使用者要的 未繳只算帳單 未出帳不加進來
  it("信用卡未繳只算帳單：國泰卡 10/5 結帳的 12,480（還沒填帳單照紀錄估）算，10/10 刷的 7,000 與台新卡從沒結帳的 3,000 不算，停用的卡也不算", () => {
    expect(heroOf().cardOwed).toBe(12_480);
  });

  it("沒有那一類帳戶就不寫那一段", () => {
    expect(heroOf({ accounts: ACCOUNTS.filter((item) => item.kind === "deposit"), holdings: [] })).toEqual({ total: 132300, change: null, deposit: 132300, settling: null, investment: null, cardOwed: null });
  });

  it("投資帶成本，損益的百分比照成本算（臺銀證券成本 113,000 加元大證券 45,000）", () => {
    expect(heroOf().investment).toMatchObject({ cost: 158_000 });
  });

  it("比昨天照走勢算好的帶進來；還沒交割的只算啟用中的存款帳戶，寫最早的那一天（同一天的加起來）與之後還有幾天", () => {
    const hero = heroOf({}, {
      change: { total: 12_480, investment: 9_870 },
      pending: [
        { accountId: 1, date: "2026-10-16", amount: -4_916 },
        { accountId: 2, date: "2026-10-16", amount: 1_300 },
        { accountId: 1, date: "2026-10-19", amount: -1_000 },
        { accountId: 8, date: "2026-10-15", amount: -9_999 },
      ],
    });
    expect(hero.change).toEqual({ total: 12_480, investment: 9_870 });
    expect(hero.settling).toEqual({ date: "2026-10-16", amount: -3_616, later: 1 });
  });
});

describe("總覽的持股表", () => {
  it("啟用中的證券帳戶的持股照市值由大到小（跟投資頁一樣），0 股的與停用帳戶的不列；市值照收盤價、損益照成本", () => {
    const data = input({
      holdings: [holding(1, "0050", 100, 18000), holding(2, "006208", 1000, 95000), { ...holding(3, "2330", 0, 0) }, { ...holding(4, "2412", 10, 1200), accountId: 9 }],
    });
    // 0050 100 股 × 195.00 = 19,500 成本 18,000 006208 1,000 股 × 106.50 = 106,500 成本 95,000
    expect(holdingRows(data, accountsState(data)).map((row) => [row.symbol, row.value, row.profit])).toEqual([
      ["006208", 106_500, 11_500],
      ["0050", 19_500, 1_500],
    ]);
  });
});

describe("總覽的帳戶小卡", () => {
  const tilesOf = (overrides: Partial<AccountsInput> = {}) => {
    const data = input(overrides);
    return accountTiles(data, accountsState(data));
  };

  it("只列啟用中的帳戶：銀行帳戶、證券帳戶、信用卡依序排；銀行寫餘額，證券寫市值（有持股的照收盤價），信用卡寫未繳", () => {
    // 生活費帳戶 86,000 + 43,000 - 5,000 臺銀證券 100 × 195.00 + 1,000 × 106.50
    // 國泰卡 10/5 結帳的 12,480 還沒繳 10/10 刷的是未出帳 台新卡從沒結帳過
    expect(tilesOf().map((tile) => [tile.name, tile.kind, tile.amount])).toEqual([
      ["台銀", "deposit", 8300],
      ["生活費帳戶", "deposit", 124000],
      ["臺銀證券", "investment", 126000],
      ["元大證券", "investment", 50000],
      ["國泰卡", "credit", 12480],
      ["台新卡", "credit", 0],
    ]);
  });

  it("信用卡用自己選的卡面顏色，跟帳戶頁那張卡一樣；銀行與證券帳戶沒有卡面", () => {
    const accounts = ACCOUNTS.map((item) => (item.id === 6 ? { ...item, cardStyle: "black" as const } : item));
    const tiles = tilesOf({ accounts });

    expect(tiles.find((tile) => tile.name === "國泰卡")?.cardStyle).toBe("black");
    expect(tiles.filter((tile) => tile.kind !== "credit").every((tile) => tile.cardStyle === null)).toBe(true);
  });

  it("股價讀不到：有持股的證券帳戶先照成本寫", () => {
    expect(tilesOf({ quotes: null }).find((tile) => tile.name === "臺銀證券")?.amount).toBe(113000);
  });
});

describe("我要…", () => {
  const view = (overrides: Partial<AccountsInput> = {}) => {
    const data = input(overrides);
    return quickActionsView(data, accountsState(data), [{ id: 11, name: "餐飲", kind: "expense" }], [{ holdingId: 2, accountId: 1 }]);
  };

  it("信用卡：只列啟用中的卡；選卡時每張寫帳戶頁那張卡的狀態", () => {
    expect(view().cards.map(({ name }) => name)).toEqual(["國泰卡", "台新卡"]);
    // 10/10 刷的 7,000 在 10/5 結帳之後
    expect(view().cards[0].status).toEqual(["結帳日 10/5", "未出帳 $7,000", "待填帳單"]);
  });

  it("沒有結帳日的卡填了帳單還沒繳清：寫本期應繳，不再是待填帳單", () => {
    const billed = view({ cardBills: [{ id: 2, accountId: 7, statementDate: "2026-10-12", dueDate: "2026-10-30", amount: 3000, paid: 0, lastPaidOn: null }] });
    const status = billed.cards.find((card) => card.name === "台新卡")?.status;

    expect(status).toContain("本期應繳 $3,000");
    expect(status).not.toContain("待填帳單");
  });

  it("國泰卡 10/5 的帳單填了以後就不用再填帳單：寫本期應繳", () => {
    const filled = view({ cardBills: [{ id: 1, accountId: 6, statementDate: "2026-10-05", dueDate: "2026-10-20", amount: 12480, paid: 0, lastPaidOn: null }] });
    const status = filled.cards.find((card) => card.name === "國泰卡")?.status;

    expect(status).toContain("本期應繳 $12,480");
    expect(status).not.toContain("待填帳單");
  });

  it("買賣股票：每一檔持股都能選；定期定額的扣款帳戶是買賣的預設", () => {
    const { holdings } = view();

    expect(holdings.map((target) => [target.holding.symbol, target.accountName])).toEqual([
      ["006208", "臺銀證券"],
      ["0050", "臺銀證券"],
    ]);
    expect(holdings[0].holding.settlementAccountId).toBe(1);
  });

  it("更新餘額：信用卡照帳單繳、有持股的證券帳戶照股價算，都不能選；停用的也不列", () => {
    expect(view().balances.map((target) => target.name)).toEqual(["台銀", "生活費帳戶", "元大證券"]);
  });

  it("繳卡費與買賣的扣款帳戶只有啟用中的存款帳戶", () => {
    expect(view().depositAccounts.map((option) => option.name)).toEqual(["台銀", "生活費帳戶"]);
  });
});

const entry = (key: string, action: "bill" | "pay" | "confirm" | "allocate"): PendingEntry => ({ row: { key, action }, rule: null });

describe("這個月要做的事", () => {
  // 照 monthChecklist 排好的順序 上個月沒做完的在最上面 其他照日期
  const ITEMS = [
    item({ key: "recurring:3:2026-09", title: "電費", date: "2026-09-20", state: "overdue", carriedOver: true, ruleId: 3, actionable: true }),
    item({ key: "recurring:7:2026-10", title: "健身房", date: "2026-10-01", state: "skipped", ruleId: 7 }),
    item({ key: "recurring:9:2026-10", title: "保險", date: "2026-10-02", state: "done", doneOn: "2026-10-06", ruleId: 9 }),
    item({ key: "card:9:2026-09-15", title: "玉山卡", kind: "card", date: "2026-10-03", state: "done", amount: 2400, doneOn: "2026-10-01", cardId: 9, cardStage: "paid" }),
    item({ key: "card:6:2026-10-05", title: "國泰卡", kind: "card", date: "2026-10-05", state: "todo", amount: 7000, estimated: true, cardId: 6, actionable: true, cardStage: "needs-bill" }),
    item({ key: "recurring:1:2026-10", title: "薪水", kind: "salary", date: "2026-10-10", state: "done", amount: 52000, doneOn: "2026-10-10", ruleId: 1 }),
    item({ key: "recurring:5:2026-10", title: "Netflix", date: "2026-10-12", state: "auto-done", amount: 390, doneOn: "2026-10-12", ruleId: 5 }),
    item({ key: "recurring:3:2026-10", title: "電費", date: "2026-10-20", state: "todo", amount: 1800, ruleId: 3 }),
    item({ key: "card:7:2026-10-25", title: "台新卡", kind: "card", date: "2026-10-25", state: "todo", amount: null, cardId: 7, cardStage: "unbilled" }),
    item({ key: "recurring:8:2026-10", title: "手機費", date: "2026-10-28", state: "auto", amount: 599, ruleId: 8 }),
    item({ key: "recurring:4:2026-11", title: "房租收入", date: "2026-11-03", state: "todo", upcoming: true, ruleId: 4 }),
  ];
  const ENTRIES = [entry("card:6:2026-10-05", "bill"), entry("recurring:3:2026-10", "confirm"), entry("recurring:3:2026-09", "confirm"), entry("recurring:1:2026-10", "allocate")];
  const rows = checklistRows({ items: ITEMS, entries: ENTRIES, today: TODAY, incomeRules: new Set([4]) });
  const rowOf = (key: string) => rows.find((row) => row.key === key)!;

  it("日期與狀態分開：上個月沒做完的標「上個月」；做完的寫哪天完成，還沒到的寫還有幾天；信用卡寫結帳或截止", () => {
    expect(rows.map((row) => [row.title, row.date, row.note])).toEqual([
      ["電費", "上個月 9/20", null],
      ["健身房", "10/1", "已略過"],
      ["保險", "10/2", "10/6 完成"],
      ["玉山卡", "10/3 截止", "10/1 繳清"],
      ["國泰卡", "10/5 已結帳", "待填帳單"],
      ["薪水", "10/10", "完成"],
      ["Netflix", "10/12", "已自動記帳"],
      ["電費", "10/20", "先處理前一期"],
      ["台新卡", "10/25 結帳", "結帳後填帳單"],
      ["手機費", "10/28", "自動記帳"],
      ["房租收入", "11/3", "還有 19 天"],
    ]);
  });

  it("逾期的有「逾期 N 天」的標籤；收入加正號，還沒填帳單的金額是估計，還沒結帳的沒有金額", () => {
    expect(rowOf("recurring:3:2026-09").badge).toEqual({ label: "逾期 25 天", tone: "danger" });
    expect(rowOf("recurring:1:2026-10").amountText).toBe("+$52,000");
    expect(rowOf("recurring:4:2026-11").amountText).toBe("+$1,000");
    expect(rowOf("card:6:2026-10-05").amountText).toBe("約 $7,000");
    expect(rowOf("card:7:2026-10-25").amountText).toBe("");
  });

  it("只有現在就能處理的列接上視窗的內容（要先處理更早那一期的、做完的都沒有按鈕）", () => {
    expect(rows.filter((row) => row.entry !== null).map((row) => row.key)).toEqual(["recurring:3:2026-09", "card:6:2026-10-05"]);
  });

  it("還有幾件要做（含逾期、還沒結帳與下個月初的），最近一件是上個月沒做完的", () => {
    const summary = checklistSummary(ITEMS);

    expect(summary.remaining).toBe(5);
    expect(summary.next?.key).toBe("recurring:3:2026-09");
    expect(checklistSummary(ITEMS.filter((it) => it.state === "done"))).toEqual({ remaining: 0, next: null });
  });

  // 這個月要做的事的標題列寫幾件要先處理 跟首頁的今天要注意同一份
  it("要先處理的是逾期與待填帳單（上個月的電費與國泰卡），其中逾期 1 件", () => {
    const urgent = urgentRows(rows);

    expect(urgent).toHaveLength(2);
    expect(urgent.filter((row) => row.tone === "danger")).toHaveLength(1);
  });

  it("沒有逾期也沒有待填帳單：要先處理是 0 件", () => {
    const done = checklistRows({ items: ITEMS.filter((it) => it.state !== "overdue" && it.cardStage !== "needs-bill"), entries: ENTRIES, today: TODAY, incomeRules: new Set() });

    expect(urgentRows(done)).toEqual([]);
  });
});

describe("本月收支", () => {
  const category = (id: number, name: string, kind: "income" | "expense", icon: string | null, monthlyBudget: number | null = null): CategoryLike & { icon: string | null } => ({ id, name, kind, monthlyBudget, icon });
  const total = (categoryId: number | null, kind: "income" | "expense", amount: number, month = "2026-10"): CategoryMonthTotal => ({ categoryId, kind, month, amount });
  const CATEGORIES = [category(1, "薪水", "income", "briefcase"), category(2, "餐飲", "expense", "utensils", 6000), category(3, "交通", "expense", "bus")];

  it("收入、支出與存下（上個月的不算）；支出分類照金額排，每列帶分類的圖示", () => {
    const view = monthView(CATEGORIES, [total(1, "income", 43000), total(2, "expense", 6500), total(3, "expense", 5500), total(3, "expense", 900, "2026-09")], "2026-10");

    expect([view.income, view.expense, view.saved]).toEqual([43000, 12000, 31000]);
    expect(view.rows.map((row) => [row.name, row.spent, row.icon])).toEqual([
      ["餐飲", 6500, "utensils"],
      ["交通", 5500, "bus"],
    ]);
  });
});

describe("本月分類支出的橫條", () => {
  const category = (id: number, name: string, monthlyBudget: number | null): CategoryLike => ({ id, name, kind: "expense", monthlyBudget });
  const spent = (categoryId: number | null, amount: number): CategoryMonthTotal => ({ categoryId, kind: "expense", month: "2026-10", amount });
  const CATEGORIES = [category(2, "餐飲", 6000), category(3, "交通", null), category(4, "娛樂", 4000), category(5, "帳單", 3000)];
  const bars = categoryBars(expenseRows(CATEGORIES, [spent(2, 6500), spent(3, 2500), spent(4, 1000)], "2026-10"));

  it("有預算的畫已用多少（超過的畫滿、標成超過），沒有預算的畫佔本月支出的比例；設了預算還沒花的是 0", () => {
    // 本月支出 6,500 + 2,500 + 1,000 = 10,000 交通 2,500 佔 25%
    expect(bars.map((bar) => [bar.name, bar.percent, bar.overBudget])).toEqual([
      ["餐飲", 100, true],
      ["交通", 25, false],
      ["娛樂", 25, false],
      ["帳單", 0, false],
    ]);
  });

  it("這個月還沒有支出：沒有預算的也不會除以 0", () => {
    expect(categoryBars(expenseRows(CATEGORIES, [], "2026-10")).map((bar) => bar.percent)).toEqual([0, 0, 0]);
  });
});

describe("urgentRows：不能再放著的事，放在首頁與總覽的提示列", () => {
  const row = (fields: Partial<ChecklistRow>): ChecklistRow => ({ key: "k", title: "CUBE 卡", state: "todo", date: "11/5", note: null, amountText: "$1,200", badge: null, entry: null, ...fields });
  const bill = { row: { action: "bill" } } as PendingEntry;
  const confirm = { row: { action: "confirm" } } as PendingEntry;

  it("逾期的是紅色，寫出逾期幾天與金額", () => {
    expect(urgentRows([row({ state: "overdue", badge: { label: "逾期 2 天", tone: "danger" } })])).toEqual([{ key: "k", tone: "danger", title: "CUBE 卡", detail: "逾期 2 天 $1,200" }]);
  });

  it("等著填的帳單是提醒，金額讀不到時不留多的空白", () => {
    expect(urgentRows([row({ entry: bill, amountText: "" })])).toEqual([{ key: "k", tone: "warning", title: "CUBE 卡", detail: "待填帳單" }]);
  });

  it("還沒到期、做完的都不提醒：這些留在這個月要做的事", () => {
    expect(urgentRows([row({ entry: confirm }), row({ state: "done" }), row({ state: "auto" })])).toEqual([]);
  });
});
