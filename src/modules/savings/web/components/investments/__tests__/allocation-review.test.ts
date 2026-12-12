import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { markup, textOf } from "@/dev/test-helpers";
import type { HoldingAllocation } from "../../../../lib/allocation";
import type { MonthReview } from "../../../../lib/review";
import { AllocationCard } from "../allocation-card";
import { MonthReviewCard } from "../month-review";

const textIn = (html: string) => textOf(html, { spaced: true });

/** 那一列的 li 之後才是下一列 */
const rowOf = (html: string, symbol: string) => html.match(new RegExp(`<li[^>]*>(?:(?!</li>).)*>${symbol}<(?:(?!</li>).)*</li>`))?.[0] ?? "";

const ALLOCATION: HoldingAllocation = {
  priced: true,
  total: 100_000,
  groups: [
    { kind: "etf", value: 30_000, percent: 30 },
    { kind: "stock", value: 70_000, percent: 70 },
  ],
  rows: [
    { symbol: "2330", name: "台積電", kind: "stock", value: 45_000, percent: 45, concentrated: true },
    { symbol: "0050", name: "元大台灣50", kind: "etf", value: 30_000, percent: 30, concentrated: false },
    { symbol: "2454", name: "聯發科", kind: "stock", value: 25_000, percent: 25, concentrated: false },
  ],
};

describe("持股配置", () => {
  it("每檔一列寫代號、名稱、市值與百分比（到小數一位），上面一條分 ETF 與個股", () => {
    const text = textIn(markup(createElement(AllocationCard, { allocation: ALLOCATION })));

    expect(text).toContain("持股配置");
    expect(text).toMatch(/ETF \$30,000 30\.0%/);
    expect(text).toMatch(/個股 \$70,000 70\.0%/);
    expect(text).toMatch(/2330 台積電 \$45,000 45\.0%/);
    expect(text).toMatch(/2454 聯發科 \$25,000 25\.0%/);
  });

  it("站長的決定：單一個股超過四成時那一條是橙色，再寫一句提醒；其他列不標", () => {
    const html = markup(createElement(AllocationCard, { allocation: ALLOCATION }));

    expect(textIn(html)).toContain("台積電 佔持股市值 45.0%，超過四成");
    expect(rowOf(html, "2330")).toContain("data-over");
    expect(rowOf(html, "0050")).not.toContain("data-over");
    expect(rowOf(html, "2454")).not.toContain("data-over");
  });

  it("ETF 超過四成不提醒（只提醒個股）", () => {
    const etfHeavy: HoldingAllocation = {
      priced: true,
      total: 100_000,
      groups: [{ kind: "etf", value: 100_000, percent: 100 }],
      rows: [{ symbol: "006208", name: "富邦台50", kind: "etf", value: 100_000, percent: 100, concentrated: false }],
    };
    const html = markup(createElement(AllocationCard, { allocation: etfHeavy }));

    expect(textIn(html)).not.toContain("超過四成");
    expect(html).not.toContain("data-over");
  });

  it("讀不到股價_寫股價暫時無法讀取，不畫比例", () => {
    const text = textIn(markup(createElement(AllocationCard, { allocation: { priced: false } })));

    expect(text).toContain("股價暫時無法讀取");
    expect(text).not.toContain("%");
  });
});

const NOVEMBER: MonthReview = {
  month: "2026-11",
  current: false,
  start: { day: "2026-10-31", value: 226_000 },
  end: { day: "2026-11-30", value: 241_820 },
  change: 15_820,
  netBuy: 22_831,
  move: -7_011,
  realized: -285,
  sells: 1,
  trades: [{ id: 4, date: "2026-11-25", side: "sell", symbol: "00679B", name: "元大美債20年", shares: 100, amount: 2_555, cost: 2_840, realized: -285 }],
};

const DECEMBER: MonthReview = {
  month: "2026-12",
  current: true,
  start: { day: "2026-11-30", value: 241_820 },
  end: { day: "2026-12-11", value: 258_235 },
  change: 16_415,
  netBuy: 5_307,
  move: 11_108,
  realized: 1_053,
  sells: 1,
  trades: [
    { id: 7, date: "2026-12-10", side: "buy", symbol: "00878", name: "國泰永續高股息", shares: 500, amount: 11_165, cost: null, realized: null },
    { id: 6, date: "2026-12-09", side: "sell", symbol: "2330", name: "台積電", shares: 10, amount: 10_853, cost: 9_800, realized: 1_053 },
  ],
};

const reviewHtml = (reviews: MonthReview[]) => markup(createElement(MonthReviewCard, { reviews }));

describe("每月回顧", () => {
  it("一打開是這個月：月初市值、目前市值（收盤日）、市值變化分成淨買進與漲跌、已實現損益", () => {
    const text = textIn(reviewHtml([NOVEMBER, DECEMBER]));

    expect(text).toContain("2026 年 12 月");
    expect(text).toMatch(/月初市值 \$241,820 11\/30/);
    expect(text).toMatch(/目前市值 \$258,235 12\/11 收盤/);
    expect(text).toMatch(/市值變化 \+\$16,415 淨買進 \$5,307 漲跌 \+\$11,108/);
    expect(text).toMatch(/已實現損益 \+\$1,053 賣出 1 筆/);
    expect(text).not.toContain("2026 年 11 月");
  });

  it("切換月份：能往前看還有資料的月份，這個月時下一個月不能按", () => {
    const html = reviewHtml([NOVEMBER, DECEMBER]);
    const previous = html.match(/<button[^>]*aria-label="上一個月[^"]*"[^>]*>/)?.[0] ?? "";
    const next = html.match(/<button[^>]*aria-label="下一個月[^"]*"[^>]*>/)?.[0] ?? "";

    expect(previous).not.toBe("");
    expect(previous).not.toContain("disabled");
    expect(next).toContain("disabled");
  });

  it("只有這個月（資料不夠）_上一個月也不能按", () => {
    const html = reviewHtml([DECEMBER]);

    expect(html.match(/<button[^>]*aria-label="上一個月[^"]*"[^>]*>/)?.[0]).toContain("disabled");
  });

  it("買賣明細：日期照成交日、買賣、代號名稱、股數與金額；賣出那筆多寫成本與已實現損益", () => {
    const text = textIn(reviewHtml([DECEMBER]));

    expect(text).toMatch(/12\/10 買進 00878 國泰永續高股息 \$11,165 500 股/);
    expect(text).toMatch(/12\/9 賣出 2330 台積電 \$10,853 10 股/);
    expect(text).toMatch(/已實現損益（成本 \$9,800） \+\$1,053/);
  });

  it("沒有分開存手續費與證交稅_不畫這兩欄；也不給買賣建議", () => {
    const text = textIn(reviewHtml([NOVEMBER, DECEMBER]));

    expect(text).not.toContain("手續費");
    expect(text).not.toContain("稅");
    expect(text).not.toMatch(/建議|應該/);
  });

  it("淨買進是負的（賣出比買進多）_寫淨賣出多少", () => {
    const text = textIn(reviewHtml([{ ...DECEMBER, netBuy: -4_000, move: 20_415 }]));

    expect(text).toContain("淨賣出 $4,000");
    expect(text).not.toContain("淨買進");
  });

  it("股價讀不到_目前市值寫股價暫時無法讀取，市值變化與漲跌不寫數字；還沒有月初的記錄寫沒有記錄", () => {
    const text = textIn(reviewHtml([{ ...DECEMBER, start: null, end: null, change: null, move: null }]));

    expect(text).toMatch(/月初市值 沒有記錄/);
    expect(text).toMatch(/目前市值 股價暫時無法讀取/);
    expect(text).not.toContain("漲跌");
  });

  it("這個月沒有買賣_寫一行字；持股刪掉的那一筆寫已刪除的持股", () => {
    expect(textIn(reviewHtml([{ ...DECEMBER, trades: [], realized: 0, sells: 0 }]))).toContain("這個月沒有買賣");
    expect(textIn(reviewHtml([{ ...DECEMBER, trades: [{ ...DECEMBER.trades[1], symbol: null, name: null }] }]))).toContain("已刪除的持股");
  });

  it("沒有賣出_已實現損益是 $0、寫沒有賣出", () => {
    expect(textIn(reviewHtml([{ ...DECEMBER, realized: 0, sells: 0 }]))).toMatch(/已實現損益 \$0 沒有賣出/);
  });
});
