import { createElement, type ReactNode } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, requireSession } from "@/dev/session-stub";
import { factsOf, markup as renderNode, mocksOf, textOf } from "@/dev/test-helpers";
import type { SavingsAccount, SavingsCategory, SavingsHolding, SavingsRecurring } from "../../../data/schema";
import { accountRow, checklistItem, dayFlowRow, flowRow as flow, ruleRow, SAVINGS_INFO } from "../../../dev/fixtures";
import type { CategoryMonthTotal } from "../../../lib/ledger";
import type { Quote } from "../../../lib/quotes";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/savings" }));
vi.mock("../../../service/cached", { spy: true });
vi.mock("../../overview-data", { spy: true });
// 只看總覽把什麼交給表單 表單送出另外測
vi.mock("../../actions", () => ({ setupAction: vi.fn() }));
vi.mock("../../actions-records", () => ({ addTransactionAction: vi.fn(), allocateSalaryAction: vi.fn(), updateBalanceAction: vi.fn() }));
vi.mock("../../actions-recurring", () => ({ confirmOccurrenceAction: vi.fn(), skipOccurrenceAction: vi.fn() }));
vi.mock("../../actions-investments", () => ({ buyHoldingAction: vi.fn(), createHoldingAction: vi.fn(), sellHoldingAction: vi.fn(), updateHoldingAction: vi.fn() }));
vi.mock("../../actions-cards", () => ({ enterCardBillAction: vi.fn(), payCardAction: vi.fn() }));

const cached = mocksOf(
  await import("../../../service/cached"),
  "cachedAccounts",
  "cachedCategories",
  "cachedAccountFlows",
  "cachedCategoryTotals",
  "cachedRecurring",
  "cachedHoldings",
  "cachedQuotes",
  "cachedCardFlows",
  "cachedCardBills",
  "cachedRecurringRecords",
);
const overviewData = mocksOf(await import("../../overview-data"), "loadAccounts", "loadChecklist");
const { SavingsPage, SavingsOverview } = await import("../savings-page");
const sections = await import("../../components/overview/sections");

// 台北時間 2026-10-15 中午
const NOW = new Date("2026-10-15T04:00:00Z");
const CREATED = new Date("2026-01-05T02:00:00Z");

const render = async (node: Promise<ReactNode> | ReactNode) => renderNode(await node);

const account = (values: Pick<SavingsAccount, "id" | "name" | "kind"> & Partial<SavingsAccount>) => accountRow({ createdAt: CREATED, ...values });
const ACCOUNTS = [
  account({ id: 1, name: "台銀", kind: "deposit", label: "交割", openingBalance: 8300 }),
  account({ id: 2, name: "生活費帳戶", kind: "deposit", openingBalance: 86000 }),
  account({ id: 4, name: "臺銀證券", kind: "investment", openingBalance: 100000, openingCost: 100000 }),
  account({ id: 6, name: "國泰卡", kind: "credit", statementDay: 5, payFromAccountId: 2 }),
  account({ id: 8, name: "舊帳戶", kind: "deposit", openingBalance: 9000, active: false }),
];
const category = (id: number, name: string, kind: "income" | "expense", monthlyBudget: number | null = null, icon: string | null = null): SavingsCategory => ({
  id,
  userId: "u",
  kind,
  name,
  monthlyBudget,
  sortOrder: id,
  createdAt: CREATED,
  icon,
});
const CATEGORIES = [category(1, "薪水", "income", null, "briefcase"), category(2, "餐飲", "expense", 6000, "utensils"), category(3, "交通", "expense", null, "bus")];
const FLOWS = [flow(2, "2026-10", { income: 43000, expense: 5000 }), flow(6, "2026-09", { expense: 12480 }), flow(6, "2026-10", { expense: 7000 })];
const total = (categoryId: number | null, kind: "income" | "expense", amount: number): CategoryMonthTotal => ({ categoryId, kind, month: "2026-10", amount });
const TOTALS = [total(1, "income", 43000), total(2, "expense", 6500), total(3, "expense", 5500)];
const CARD_FLOWS = [dayFlowRow(6, "2026-09-20", { expense: 12480 }), dayFlowRow(6, "2026-10-10", { expense: 7000 })];
const holding = (id: number, symbol: string, shares: number, cost: number): SavingsHolding => ({ id, userId: "u", accountId: 4, symbol, name: `${symbol} 名稱`, shares, cost, sortOrder: id, createdAt: CREATED });
const HOLDINGS = [holding(1, "006208", 1000, 95000), holding(2, "0050", 100, 18000)];
const quote = (symbol: string, closeCents: number): Quote => ({ symbol, name: symbol, closeCents, date: "2026-10-14", market: "twse" });
const QUOTES = [quote("006208", 10650), quote("0050", 19500)];
const rule = (values: Pick<SavingsRecurring, "id" | "kind" | "amount" | "accountId" | "dayOfMonth"> & Partial<SavingsRecurring>) => ruleRow({ createdAt: CREATED, ...values });
const RULES = [
  rule({ id: 1, name: "薪水", kind: "income", amount: 52000, accountId: 2, categoryId: 1, dayOfMonth: 20, allocate: true }),
  rule({ id: 2, kind: "transfer", amount: 5000, accountId: 1, counterAccountId: 4, holdingId: 1, dayOfMonth: 15 }),
  rule({ id: 3, name: "Netflix", kind: "expense", amount: 390, accountId: 6, dayOfMonth: 12, mode: "auto" }),
];

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  requireSession.mockReset();
  cached.cachedAccounts.mockReset().mockResolvedValue(ACCOUNTS);
  cached.cachedCategories.mockReset().mockResolvedValue(CATEGORIES);
  cached.cachedAccountFlows.mockReset().mockResolvedValue(FLOWS);
  cached.cachedCategoryTotals.mockReset().mockResolvedValue(TOTALS);
  cached.cachedRecurring.mockReset().mockResolvedValue(RULES);
  cached.cachedHoldings.mockReset().mockResolvedValue(HOLDINGS);
  cached.cachedQuotes.mockReset().mockResolvedValue(QUOTES);
  cached.cachedCardFlows.mockReset().mockResolvedValue(CARD_FLOWS);
  cached.cachedCardBills.mockReset().mockResolvedValue([]);
  cached.cachedRecurringRecords.mockReset().mockResolvedValue([]);
  overviewData.loadAccounts.mockReset();
  overviewData.loadChecklist.mockReset();
});

/** 每一區載入完的樣子 */
const wholePage = async () =>
  (
    await Promise.all(
      [
        sections.HeroSection(),
        sections.QuickActionsSection(),
        sections.KeyFiguresSection(),
        sections.CategorySpendSection(),
        sections.TrendSection(),
        sections.ChecklistSection(),
        sections.AccountsSection(),
      ].map(render),
    )
  ).join("") + (await render(SavingsOverview()));

describe("理財的總覽頁", () => {
  it("頁首是理財，分頁列照順序是總覽、紀錄、帳戶、投資、每月固定、設定，總覽是目前這一頁", () => {
    const markup = renderNode(createElement(SavingsPage, { info: SAVINGS_INFO }));
    const tabs = [...markup.slice(markup.indexOf('aria-label="理財的頁面"')).matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((m) => [m[0].match(/href="([^"]*)"/)?.[1], textOf(m[1]), m[0].includes('aria-current="page"')]);

    expect(markup).toMatch(/<h1[^>]*>理財<\/h1>/);
    expect(tabs).toEqual([
      ["/savings", "總覽", true],
      ["/savings/records", "紀錄", false],
      ["/savings/accounts", "帳戶", false],
      ["/savings/investments", "投資", false],
      ["/savings/recurring", "每月固定", false],
      ["/savings/settings", "設定", false],
    ]);
    expect(textOf(markup)).toContain("載入總覽…");
  });

  it("橫幅是照片：標題下面是總資產，右邊是常用動作", () => {
    const markup = renderNode(createElement(SavingsPage, { info: SAVINGS_INFO }));
    const banner = markup.slice(0, markup.indexOf('aria-label="理財的頁面"'));

    expect(banner).toMatch(/<img[^>]*src="\/images\/finance\/taipei-dusk\.webp"/);
    expect(textOf(banner)).toContain("載入總資產…");
    expect(textOf(banner)).toContain("載入常用的動作…");
  });

  it("橫幅的標題旁寫現在的年月（台北時間）", async () => {
    expect(textOf(await render(sections.BannerMonth()))).toBe("2026 年 10 月");
  });

  it("這個月要做的事處理完那一列的按鈕會不見：焦點交給一直都在的整頁外框（訊息改用提示視窗）", () => {
    const markup = renderNode(createElement(SavingsPage, { info: SAVINGS_INFO }));

    expect(markup).toMatch(/^(?:<link[^>]*>)*<div[^>]*class="theme-savings"[^>]*><div[^>]*data-focus-frame=""[^>]*tabindex="-1"[^>]*>[\s\S]*載入總覽…/);
  });

  // 站長同意的樣稿 左欄資產走勢與本月分類支出 右欄這個月要做的事與帳戶 每月收支留在左欄最下面
  // 站長選的 手機單欄時待辦在圖表前面 不用滑過三張圖 文件順序也是報讀器與 Tab 的順序
  it("由上而下：開始設定、一排重點數字、這個月要做的事、帳戶，接著資產走勢、本月分類支出、每月收支（寬螢幕再把待辦排到右欄）", async () => {
    // 還沒設定每月固定支出 開始設定才會出現
    cached.cachedRecurring.mockResolvedValue(RULES.filter((item) => item.name !== "Netflix"));

    const markup = await render(SavingsOverview());
    const order = ["開始設定", "載入本月重點…", "載入這個月要做的事…", "載入帳戶…", "載入資產走勢…", "載入本月分類支出…", "載入每月收支…"].map((label) => markup.indexOf(label));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  // 重點數字已經寫了幾件 這個月要做的事也列出逾期的 不再多一條提示列
  it("要先處理不再另外一條提示列；常用動作在橫幅裡，不在內容裡", async () => {
    const markup = await render(SavingsOverview());

    expect(markup).not.toContain("notice-strip");
    expect(markup).not.toContain("載入常用的動作…");
  });

  it("每一區都用登入者的 id 讀", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    await wholePage();

    for (const fn of [cached.cachedAccounts, cached.cachedCategories, cached.cachedAccountFlows, cached.cachedCategoryTotals, cached.cachedRecurring, cached.cachedHoldings, cached.cachedCardFlows, cached.cachedCardBills, cached.cachedRecurringRecords]) {
      expect(fn.mock.calls.length).toBeGreaterThan(0);
      for (const call of fn.mock.calls) expect(call[0]).toBe(OTHER_SESSION.id);
    }
    for (const fn of [overviewData.loadAccounts, overviewData.loadChecklist]) for (const call of fn.mock.calls) expect(call[0]).toBe(OTHER_SESSION.id);
  });
});

describe("開始設定", () => {
  it("還沒有帳戶：整個總覽只有開始設定，五步都連到新增的視窗；也還沒有分類時上面先有「開始使用」", async () => {
    cached.cachedAccounts.mockResolvedValue([]);
    cached.cachedCategories.mockResolvedValue([]);
    cached.cachedRecurring.mockResolvedValue([]);

    const markup = await render(SavingsOverview());

    expect(textOf(markup)).toContain("已完成 0/5");
    expect(textOf(markup)).toContain("開始使用");
    expect(markup).not.toContain("載入總資產…");
    expect(markup).not.toContain("載入這個月要做的事…");
  });

  it("五步都做完：不再出現", async () => {
    cached.cachedAccounts.mockResolvedValue([...ACCOUNTS, account({ id: 9, name: "國泰證券", kind: "investment" })]);
    cached.cachedRecurring.mockResolvedValue([...RULES, rule({ id: 4, name: "房租", kind: "expense", amount: 15000, accountId: 2, dayOfMonth: 5 })]);

    expect(await render(SavingsOverview())).not.toContain("開始設定");
  });
});

describe("總資產", () => {
  it("總資產是啟用中的存款加投資市值（有持股時用股數 × 收盤價）；存款、投資、損益與收盤日期、信用卡未繳各一列", async () => {
    const markup = await render(sections.HeroSection());
    const text = textOf(markup);

    // 8,300 + (86,000 + 43,000 - 5,000)
    // + 1,000 × 106.50 + 100 × 195.00 停用的與信用卡不算
    expect(text).toContain("總資產$258,300");
    // 損益 126,000 - 113,000
    // 信用卡未繳只算國泰卡 10/5 結帳的 12,480 結帳後刷的 7,000 是未出帳 使用者要的
    expect(factsOf(markup)).toEqual([
      ["存款", "$132,300"],
      ["投資市值", "$126,000"],
      ["損益（10/14 收盤）", "+$13,000"],
      ["信用卡未繳", "$12,480"],
    ]);
  });

  it("股價讀不到：寫暫時無法讀取，不寫損益與收盤日期", async () => {
    cached.cachedQuotes.mockResolvedValue(null);

    const facts = factsOf(await render(sections.HeroSection()));

    expect(facts).toContainEqual(["股價", "暫時無法讀取"]);
    expect(facts.map(([label]) => label).join()).not.toContain("損益");
  });

  it("沒有持股時不查股價；有持股時用排序去重的代號查", async () => {
    await render(sections.HeroSection());
    expect(cached.cachedQuotes).toHaveBeenCalledWith(["0050", "006208"]);

    cached.cachedQuotes.mockClear();
    cached.cachedHoldings.mockResolvedValue([]);
    await render(sections.HeroSection());
    expect(cached.cachedQuotes).not.toHaveBeenCalled();
  });
});

describe("這個月要做的事", () => {
  it("沒有任何固定收支與信用卡：一句說明加上「設定薪水與每月固定」（連到每月固定頁）", async () => {
    cached.cachedRecurring.mockResolvedValue([]);
    cached.cachedAccounts.mockResolvedValue(ACCOUNTS.filter((item) => item.kind !== "credit"));

    const markup = await render(sections.ChecklistSection());

    expect(markup).toMatch(/<a [^>]*href="\/savings\/recurring"[^>]*>(?:(?!<\/a>).)*設定薪水與每月固定/);
  });

  it("照 loadChecklist 的資料一列一件，要處理的接上待處理的視窗；標題列寫還有幾件", async () => {
    const view = await overviewData.loadChecklist(OTHER_SESSION.id, NOW);
    overviewData.loadChecklist.mockResolvedValue({
      ...view,
      items: [
        checklistItem({ key: "card:6:2026-10-05", title: "國泰卡", kind: "card", date: "2026-10-05", state: "todo", amount: 19480, estimated: true, cardId: 6, actionable: true, cardStage: "needs-bill" }),
        checklistItem({ key: "recurring:3:2026-10", title: "Netflix", date: "2026-10-12", state: "auto-done", amount: 390, doneOn: "2026-10-12", ruleId: 3 }),
      ],
    });

    const markup = await render(sections.ChecklistSection());

    expect(textOf(markup)).toContain("還有 1 件");
    expect(markup).toMatch(/aria-label="填帳單：國泰卡"/);
    expect(textOf(markup)).toContain("Netflix");
  });
});

describe("一排重點數字", () => {
  it("本月收入、本月支出、本月結餘照分類的合計；要先處理是逾期與待填帳單的件數（國泰卡 10/5 結帳還沒填帳單）", async () => {
    const markup = await render(sections.KeyFiguresSection());

    expect(factsOf(markup)).toEqual([
      ["本月收入", "+$43,000"],
      ["本月支出", "$12,000"],
      ["本月結餘", "+$31,000"],
      ["要先處理", "1 件"],
    ]);
    expect(textOf(markup)).not.toContain("逾期");
  });

  it("有逾期的：要先處理旁邊多一個「N 件逾期」的標籤", async () => {
    const view = await overviewData.loadChecklist(OTHER_SESSION.id, NOW);
    overviewData.loadChecklist.mockResolvedValue({
      ...view,
      items: [
        checklistItem({ key: "card:6:2026-09-05", title: "國泰卡", kind: "card", date: "2026-10-01", state: "overdue", amount: 12480, cardId: 6, cardStage: "unpaid" }),
        checklistItem({ key: "card:6:2026-10-05", title: "國泰卡", kind: "card", date: "2026-10-05", state: "todo", amount: 7000, estimated: true, cardId: 6, actionable: true, cardStage: "needs-bill" }),
      ],
    });

    const markup = await render(sections.KeyFiguresSection());

    expect(factsOf(markup)).toContainEqual(["要先處理", "2 件"]);
    expect(markup).toMatch(/class="chip chip-danger[^"]*"[^>]*>(?:(?!<\/span>).)*<\/span>1 件逾期<\/span>/);
  });

  it("這個月花的比賺的多：寫「本月多花」多少，不寫負的結餘", async () => {
    cached.cachedCategoryTotals.mockResolvedValue([total(1, "income", 3000), total(2, "expense", 12110)]);

    expect(factsOf(await render(sections.KeyFiguresSection()))).toContainEqual(["本月多花", "$9,110"]);
  });
});

describe("本月分類支出", () => {
  it("支出分類照金額排，有預算的寫已用與預算、超過的寫超過多少，點一列到紀錄頁篩好那個分類", async () => {
    const markup = await render(sections.CategorySpendSection());
    const rows = [...markup.matchAll(/<li><a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a><\/li>/g)].map((m) => [m[1], textOf(m[2])]);

    expect(rows).toEqual([
      ["/savings/records?category=2", "餐飲超過 $500$6,500 / $6,000"],
      ["/savings/records?category=3", "交通$5,500"],
    ]);
  });

  it("超過預算的橫條標成超過（畫成紅色），其他的不標", async () => {
    const markup = await render(sections.CategorySpendSection());
    const meters = [...markup.matchAll(/<li>(.*?)<\/li>/g)].map((m) => [textOf(m[1]).slice(0, 2), /class="fin-meter[^"]*"[^>]*data-over=""/.test(m[1])]);

    expect(meters).toEqual([
      ["餐飲", true],
      ["交通", false],
    ]);
  });

  it("這個月還沒有支出也沒有設預算：寫一句話，不畫空的圖", async () => {
    cached.cachedCategories.mockResolvedValue(CATEGORIES.map((item) => ({ ...item, monthlyBudget: null })));
    cached.cachedCategoryTotals.mockResolvedValue([total(1, "income", 3000)]);

    expect(textOf(await render(sections.CategorySpendSection()))).toContain("本月還沒有支出");
  });
});

describe("帳戶", () => {
  it("啟用中的帳戶各一張小卡：銀行帳戶寫餘額、證券帳戶寫市值、信用卡寫未繳；標題旁的「全部」連到帳戶頁", async () => {
    const markup = await render(sections.AccountsSection());
    const tiles = [...markup.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => textOf(m[1], { spaced: true }).trim());

    expect(tiles).toEqual(["台銀 $8,300", "生活費帳戶 $124,000", "臺銀證券 $126,000", "國泰卡 未繳 $12,480"]);
    expect(markup).toMatch(/<a [^>]*href="\/savings\/accounts"[^>]*>(?:(?!<\/a>).)*全部/);
  });
});

describe("介面原則", () => {
  it("主要按鈕最多一個（開始設定的下一步），沒有右下角的浮動加號", async () => {
    const markup = await wholePage();

    expect(markup.match(/class="btn-primary[ "]/g)?.length ?? 0).toBeLessThanOrEqual(1);
    expect(markup).not.toMatch(/fixed right-4/);
  });

  it("卡片標題不帶圖示，標題旁沒有裝飾用的圖示方塊", async () => {
    expect(await wholePage()).not.toContain("icon-tile");
  });
});
