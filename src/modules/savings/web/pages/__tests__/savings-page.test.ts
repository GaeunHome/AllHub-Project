import { createElement, type ReactNode } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, requireSession } from "@/dev/session-stub";
import { markup as renderNode, mocksOf, textOf } from "@/dev/test-helpers";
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
  "cachedAccountDayFlows",
  "cachedAssetDays",
  "cachedPendingSettlements",
  "cachedTradeDays",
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
  cached.cachedAccountDayFlows.mockReset().mockResolvedValue([]);
  cached.cachedAssetDays.mockReset().mockResolvedValue([]);
  cached.cachedPendingSettlements.mockReset().mockResolvedValue([]);
  cached.cachedTradeDays.mockReset().mockResolvedValue([]);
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
        sections.MonthFlowSection(),
        sections.HoldingsSection(),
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

  // 站長通過的盤後看盤樣稿 拿掉照片橫幅 標題列是標題 分頁與常用動作 下面一排報價列
  it("標題列有分頁與常用動作，下面是總資產的報價列；沒有照片", () => {
    const markup = renderNode(createElement(SavingsPage, { info: SAVINGS_INFO }));
    const header = markup.slice(0, markup.indexOf("</header>"));

    expect(markup).not.toMatch(/<img/);
    expect(textOf(header)).toContain("載入常用的動作…");
    expect(markup.indexOf("載入總資產…")).toBeGreaterThan(markup.indexOf("</header>"));
    expect(markup.indexOf("載入總資產…")).toBeLessThan(markup.indexOf("載入總覽…"));
  });

  // 站長要的 年月從標題列搬到這個月要做的事的標題旁
  it("這個月要做的事的標題旁寫現在的年月（台北時間）", async () => {
    const markup = await render(sections.ChecklistSection());
    const heading = markup.match(/<h2[^>]*id="fin-checklist"[^>]*>(.*?)<\/h2>/)?.[1] ?? "";

    expect(textOf(heading)).toBe("這個月要做的事 2026 年 10 月");
  });

  it("這個月要做的事處理完那一列的按鈕會不見：焦點交給一直都在的整頁外框（訊息改用提示視窗）", () => {
    const markup = renderNode(createElement(SavingsPage, { info: SAVINGS_INFO }));

    expect(markup).toMatch(/^(?:<link[^>]*>)*<div[^>]*class="theme-savings"[^>]*><div[^>]*data-focus-frame=""[^>]*tabindex="-1"[^>]*>[\s\S]*載入總覽…/);
  });

  // 站長通過的樣稿 寬螢幕三欄 左走勢與本月收支 中持股與每月收支 右要做的事與帳戶
  // 站長選的 手機單欄時待辦在圖表前面 不用滑過圖表 文件順序也是報讀器與 Tab 的順序
  it("由上而下：開始設定、這個月要做的事、帳戶、持股、每月收支，接著資產走勢、本月收支（寬螢幕再排成三欄）", async () => {
    // 還沒設定每月固定支出 開始設定才會出現
    cached.cachedRecurring.mockResolvedValue(RULES.filter((item) => item.name !== "Netflix"));

    const markup = await render(SavingsOverview());
    const order = ["開始設定", "載入這個月要做的事…", "載入帳戶…", "載入持股…", "載入每月收支…", "載入資產走勢…", "載入本月收支…"].map((label) => markup.indexOf(label));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  // 重點數字已經寫了幾件 這個月要做的事也列出逾期的 不再多一條提示列
  it("要先處理不再另外一條提示列；常用動作在標題列，不在內容裡", async () => {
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

/** 報價列一格是 dt 加上一或兩個 dd 數字與下面一行小字 */
const quotesOf = (markup: string) => [...markup.matchAll(/<dt>(.*?)<\/dt>(.*?)<\/div>/g)].map((m) => [textOf(m[1]), ...[...m[2].matchAll(/<dd[^>]*>(.*?)<\/dd>/g)].map((d) => textOf(d[1]))]);

describe("總資產的報價列", () => {
  it("總資產是啟用中的存款加投資市值（有持股時用股數 × 收盤價）；存款、投資市值（標收盤日）、未實現損益（百分比照成本）、信用卡未繳各一格", async () => {
    // 8,300 + (86,000 + 43,000 - 5,000) + 1,000 × 106.50 + 100 × 195.00 停用的與信用卡不算
    // 損益 126,000 - 113,000 是成本的 11.5% 信用卡未繳只算國泰卡 10/5 結帳的 12,480
    expect(quotesOf(await render(sections.HeroSection()))).toEqual([
      ["總資產", "$258,300"],
      ["存款", "$132,300"],
      ["投資市值10/14 收盤", "$126,000"],
      ["未實現損益", "+$13,000", "+11.5% 成本 $113,000"],
      ["信用卡未繳", "$12,480"],
    ]);
  });

  it("比昨天照資產走勢算：昨天的投資有排程記下的市值時，總資產與投資市值下面寫漲跌（紅漲綠跌）", async () => {
    // 昨天 10/14 存款照紀錄回推也是 132,300 投資記下 120,000
    cached.cachedAssetDays.mockResolvedValue([{ day: "2026-10-14", investment: 120_000 }]);

    const markup = await render(sections.HeroSection());

    expect(quotesOf(markup)[0]).toEqual(["總資產比昨天", "$258,300", "▲ +$6,000 +2.38%"]);
    expect(quotesOf(markup)[2]).toEqual(["投資市值10/14 收盤", "$126,000", "▲ +$6,000 +5.00%"]);
    expect(markup).toMatch(/class="fin-up"[^>]*><span aria-hidden="true">▲ <\/span>\+\$6,000/);
  });

  it("還沒交割的買進寫在存款下面（最早那天的扣款）", async () => {
    cached.cachedPendingSettlements.mockResolvedValue([{ accountId: 1, date: "2026-10-16", amount: -4916 }]);

    expect(quotesOf(await render(sections.HeroSection()))[1]).toEqual(["存款", "$132,300", "10/16 扣款 $4,916"]);
  });

  it("股價讀不到：投資市值下面寫股價暫時無法讀取，不寫損益與收盤日期", async () => {
    cached.cachedQuotes.mockResolvedValue(null);

    const quotes = quotesOf(await render(sections.HeroSection()));

    expect(quotes).toContainEqual(["投資市值", "$113,000", "股價暫時無法讀取"]);
    expect(quotes.map(([label]) => label).join()).not.toContain("損益");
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

    // 待填帳單要先處理 標題列寫幾件要先處理 用橙色
    expect(textOf(markup)).toContain("1 件要先處理");
    expect(markup).toMatch(/aria-label="填帳單：國泰卡"/);
    expect(textOf(markup)).toContain("Netflix");
  });

  it("沒有要先處理的：標題列寫還有幾件", async () => {
    const view = await overviewData.loadChecklist(OTHER_SESSION.id, NOW);
    overviewData.loadChecklist.mockResolvedValue({
      ...view,
      items: [checklistItem({ key: "recurring:2:2026-10", title: "006208 定期定額", date: "2026-10-15", state: "todo", amount: 5000, ruleId: 2 })],
    });

    expect(textOf(await render(sections.ChecklistSection()))).toContain("還有 1 件要做");
  });
});

describe("本月收支", () => {
  it("收入、支出、結餘照分類的合計，收入是紅、支出是綠（台股的紅漲綠跌，站長要的）", async () => {
    const markup = await render(sections.MonthFlowSection());
    const cells = [...markup.matchAll(/<dt>(.*?)<\/dt><dd([^>]*)>(.*?)<\/dd>/g)].map((m) => [textOf(m[1]), textOf(m[3]), m[2].includes("fin-up") ? "紅" : m[2].includes("fin-down") ? "綠" : ""]);

    expect(cells).toEqual([
      ["收入", "+$43,000", "紅"],
      ["支出", "-$12,000", "綠"],
      ["結餘", "$31,000", ""],
    ]);
  });

  it("這個月花的比賺的多：寫「多花」多少，不寫負的結餘", async () => {
    cached.cachedCategoryTotals.mockResolvedValue([total(1, "income", 3000), total(2, "expense", 12110)]);

    expect(textOf(await render(sections.MonthFlowSection()), { spaced: true })).toContain("多花 $9,110");
  });

  it("分類支出照金額排，有預算的寫已用與預算、超過的寫超過多少，點一列到紀錄頁篩好那個分類", async () => {
    const markup = await render(sections.MonthFlowSection());
    const rows = [...markup.matchAll(/<li><a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a><\/li>/g)].map((m) => [m[1], textOf(m[2])]);

    expect(rows).toEqual([
      ["/savings/records?category=2", "餐飲超過 $500$6,500 / $6,000"],
      ["/savings/records?category=3", "交通$5,500"],
    ]);
  });

  it("超過預算的橫條標成超過（理財頁畫成橙色），其他的不標", async () => {
    const markup = await render(sections.MonthFlowSection());
    const meters = [...markup.matchAll(/<li>(.*?)<\/li>/g)].map((m) => [textOf(m[1]).slice(0, 2), /class="fin-meter[^"]*"[^>]*data-over=""/.test(m[1])]);

    expect(meters).toEqual([
      ["餐飲", true],
      ["交通", false],
    ]);
  });

  it("這個月還沒有支出也沒有設預算：寫一句話，不畫空的圖", async () => {
    cached.cachedCategories.mockResolvedValue(CATEGORIES.map((item) => ({ ...item, monthlyBudget: null })));
    cached.cachedCategoryTotals.mockResolvedValue([total(1, "income", 3000)]);

    expect(textOf(await render(sections.MonthFlowSection()))).toContain("本月還沒有支出");
  });
});

describe("持股", () => {
  it("一檔一列照市值由大到小：代號、名稱、股數、收盤、市值、損益（紅漲綠跌）；標題列寫收盤日與合計市值，連到投資頁買賣", async () => {
    const markup = await render(sections.HoldingsSection());
    const rows = [...markup.matchAll(/<tr><th scope="row">(.*?)<\/tr>/g)].map((m) => textOf(m[1], { spaced: true }).trim());

    // 006208 1,000 × 106.50 = 106,500 成本 95,000 0050 100 × 195.00 = 19,500 成本 18,000
    expect(rows[0]).toContain("006208 006208 名稱");
    expect(rows[0]).toContain("$106,500 +$11,500 +12.1%");
    expect(rows[1]).toContain("$19,500 +$1,500 +8.3%");
    expect(textOf(markup, { spaced: true })).toContain("10/14 收盤");
    expect(textOf(markup, { spaced: true })).toContain("市值 $126,000");
    expect(markup).toMatch(/<a [^>]*href="\/savings\/investments"[^>]*>(?:(?!<\/a>).)*買賣/);
    expect(markup).toMatch(/<td class="fin-up">\+\$11,500/);
  });

  it("沒有持股時整區不出現", async () => {
    cached.cachedHoldings.mockResolvedValue([]);

    expect(await render(sections.HoldingsSection())).toBe("");
  });
});

describe("帳戶", () => {
  it("啟用中的帳戶一個一列：銀行帳戶寫餘額、證券帳戶寫市值、信用卡寫未繳；標題旁的「全部」連到帳戶頁", async () => {
    const markup = await render(sections.AccountsSection());
    const rows = [...markup.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => textOf(m[1], { spaced: true }).trim());

    expect(rows).toEqual(["台銀 $8,300 銀行", "生活費帳戶 $124,000 銀行", "臺銀證券 $126,000 證券", "國泰卡 未繳 $12,480 信用卡"]);
    expect(markup).toMatch(/<a [^>]*href="\/savings\/accounts"[^>]*>(?:(?!<\/a>).)*全部/);
  });

  it("還沒交割的寫在那個存款帳戶下面（扣款與入帳）", async () => {
    cached.cachedPendingSettlements.mockResolvedValue([
      { accountId: 1, date: "2026-10-16", amount: -4916 },
      { accountId: 1, date: "2026-10-19", amount: 1300 },
    ]);

    const markup = await render(sections.AccountsSection());

    expect(textOf(markup, { spaced: true })).toContain("台銀 $8,300 銀行 10/16 扣款 $4,916 10/19 入帳 $1,300");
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
