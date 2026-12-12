import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, requireSession } from "@/dev/session-stub";
import { markup, mocksOf, textOf } from "@/dev/test-helpers";
import { accountRow } from "../../../dev/fixtures";
import { trendStart } from "../../../lib/trend";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/savings/investments" }));
vi.mock("../../../service/cached", { spy: true });
// 換成只記下收到什麼的替身 這裡只看頁面讀了誰的資料 網址參數與排在哪裡
vi.mock("../../components/investments/brokerage-list", () => ({ BrokerageList: vi.fn(() => createElement("brokerage-list")) }));
vi.mock("../../components/recurring/regular-buy-list", () => ({ RegularBuyList: vi.fn(() => createElement("regular-buy-list")) }));
vi.mock("../../components/investments/allocation-card", () => ({ AllocationCard: vi.fn(() => createElement("allocation-card")) }));
vi.mock("../../components/investments/month-review", () => ({ MonthReviewCard: vi.fn(() => createElement("month-review")) }));

vi.useFakeTimers({ now: new Date("2026-10-16T04:00:00Z"), toFake: ["Date"] });

const cached = mocksOf(await import("../../../service/cached"), "cachedAccounts", "cachedAccountFlows", "cachedHoldings", "cachedRecurring", "cachedCategories", "cachedQuotes", "cachedAssetDays", "cachedTradeRecords");
const { BrokerageList } = await import("../../components/investments/brokerage-list");
const { RegularBuyList } = await import("../../components/recurring/regular-buy-list");
const { AllocationCard } = await import("../../components/investments/allocation-card");
const { MonthReviewCard } = await import("../../components/investments/month-review");
const { InvestmentsHero, InvestmentsSection } = await import("../investments-page");

const CREATED = new Date("2026-08-01T02:00:00Z");
const ACCOUNTS = [accountRow({ id: 1, name: "台銀", kind: "deposit" }), accountRow({ id: 9, name: "舊帳戶", kind: "deposit", active: false }), accountRow({ id: 6, name: "臺銀證券", kind: "investment" })];
const HOLDINGS = [
  { id: 50, userId: "u", accountId: 6, symbol: "006208", name: "富邦台灣50", shares: 238, cost: 24000, sortOrder: 0, createdAt: CREATED },
  { id: 51, userId: "u", accountId: 6, symbol: "0050", name: "元大台灣50", shares: 100, cost: 15000, sortOrder: 1, createdAt: CREATED },
];

const visit = async (search: Record<string, string | string[] | undefined> = {}) => markup(await InvestmentsSection({ searchParams: Promise.resolve(search) }));
const listProps = () => vi.mocked(BrokerageList).mock.calls[0][0];

beforeEach(() => {
  requireSession.mockReset();
  cached.cachedAccounts.mockReset().mockResolvedValue(ACCOUNTS);
  cached.cachedAccountFlows.mockReset().mockResolvedValue([]);
  cached.cachedHoldings.mockReset().mockResolvedValue(HOLDINGS);
  cached.cachedRecurring.mockReset().mockResolvedValue([]);
  cached.cachedCategories.mockReset().mockResolvedValue([]);
  cached.cachedQuotes.mockReset().mockResolvedValue([]);
  cached.cachedAssetDays.mockReset().mockResolvedValue([]);
  cached.cachedTradeRecords.mockReset().mockResolvedValue([]);
  vi.mocked(BrokerageList).mockClear();
  vi.mocked(RegularBuyList).mockClear();
  vi.mocked(AllocationCard).mockClear();
  vi.mocked(MonthReviewCard).mockClear();
});

describe("投資頁", () => {
  it("用登入者（bob）的 id 讀資料", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    await visit();

    for (const read of ["cachedAccounts", "cachedAccountFlows", "cachedHoldings", "cachedRecurring", "cachedCategories", "cachedAssetDays", "cachedTradeRecords"] as const) expect(cached[read].mock.calls[0]?.[0]).toBe(OTHER_SESSION.id);
  });

  it("股價只查持股的代號（排序去重）；沒有持股時不查", async () => {
    await visit();
    expect(cached.cachedQuotes).toHaveBeenCalledWith(["0050", "006208"]);

    cached.cachedQuotes.mockClear();
    cached.cachedHoldings.mockResolvedValue([]);
    await visit();
    expect(cached.cachedQuotes).not.toHaveBeenCalled();
  });

  it("買賣能選的帳戶：啟用中的存款帳戶", async () => {
    await visit();

    expect((listProps().depositAccounts as { id: number }[]).map((item) => item.id)).toEqual([1]);
  });

  it.each([
    [{ add: "investment" }, true],
    [{ add: "deposit" }, false],
    [{}, false],
  ])("網址 %j_新增證券帳戶的視窗要不要自己打開：%s", async (search, openAdd) => {
    await visit(search);

    expect(listProps().openAdd).toBe(openAdd);
  });

  it("定期定額一區跟每月固定頁是同一個元件，這裡不再連回投資頁", async () => {
    await visit();

    expect(vi.mocked(RegularBuyList).mock.calls[0][0]).toMatchObject({ items: [], linkToInvestments: false });
  });
});

describe("投資頁的持股配置與每月回顧", () => {
  // 238 股乘 106.50 是 25,347 100 股乘 195 是 19,500 合計 44,847
  const QUOTES = [
    { symbol: "006208", name: "富邦台灣50", closeCents: 10650, date: "2026-10-15", market: "twse" as const },
    { symbol: "0050", name: "元大台灣50", closeCents: 19500, date: "2026-10-15", market: "twse" as const },
  ];
  const reviewProps = () => vi.mocked(MonthReviewCard).mock.calls[0][0];

  it("手機的順序是站長通過的樣稿：持股之後、定期定額之前（文件順序就是報讀器與 Tab 的順序）", async () => {
    const html = await visit();
    const [list, allocation, review, regular] = ["brokerage-list", "allocation-card", "month-review", "regular-buy-list"].map((tag) => html.indexOf(`<${tag}>`));

    expect(list).toBeGreaterThanOrEqual(0);
    expect(allocation).toBeGreaterThan(list);
    expect(review).toBeGreaterThan(allocation);
    expect(regular).toBeGreaterThan(review);
  });

  it("配置照市值算（兩檔都是 ETF）", async () => {
    cached.cachedQuotes.mockResolvedValue(QUOTES);

    await visit();

    expect(vi.mocked(AllocationCard).mock.calls[0][0].allocation).toMatchObject({ priced: true, total: 44_847 });
  });

  it("每月回顧：這個月的目前市值是總市值（收盤日 10/15），月初是上個月最後一個有記錄的日子（9/30）", async () => {
    cached.cachedQuotes.mockResolvedValue(QUOTES);
    cached.cachedAssetDays.mockResolvedValue([
      { day: "2026-09-29", investment: 40_000 },
      { day: "2026-09-30", investment: 41_000 },
    ]);

    await visit();

    expect(reviewProps().reviews).toMatchObject([{ month: "2026-10", current: true, start: { day: "2026-09-30", value: 41_000 }, end: { day: "2026-10-15", value: 44_847 }, change: 3_847 }]);
  });

  it("買賣從圖的第一天讀起（每天的市值也只留到那天），涵蓋每一個能回顧的月份", async () => {
    await visit();

    expect(cached.cachedTradeRecords.mock.calls[0]?.[1]).toBe(trendStart("2026-10-16"));
  });

  it("還沒有證券帳戶_兩張都不畫", async () => {
    cached.cachedAccounts.mockResolvedValue(ACCOUNTS.filter((account) => account.kind !== "investment"));
    cached.cachedHoldings.mockResolvedValue([]);

    const html = await visit();

    expect(html).not.toContain("<allocation-card>");
    expect(html).not.toContain("<month-review>");
  });

  it("有證券帳戶但沒有持股_不畫配置，回顧照樣有（市值照帳上的數字）", async () => {
    cached.cachedHoldings.mockResolvedValue([]);

    const html = await visit();

    expect(html).not.toContain("<allocation-card>");
    expect(html).toContain("<month-review>");
  });
});

describe("投資頁橫幅的總市值", () => {
  it("用登入者（bob）的 id 讀資料，成本是兩檔相加（24,000 + 15,000）", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    const text = textOf(markup(await InvestmentsHero()), { spaced: true });

    expect(cached.cachedHoldings).toHaveBeenCalledWith(OTHER_SESSION.id);
    expect(text).toContain("總市值");
    expect(text).toContain("成本 $39,000");
  });

  it("還沒有證券帳戶_橫幅不寫數字，也不查股價", async () => {
    cached.cachedAccounts.mockResolvedValue(ACCOUNTS.filter((account) => account.kind !== "investment"));
    cached.cachedHoldings.mockResolvedValue([]);

    expect(await InvestmentsHero()).toBeNull();
    expect(cached.cachedQuotes).not.toHaveBeenCalled();
  });
});
