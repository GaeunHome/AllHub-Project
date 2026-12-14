import { describe, expect, it } from "vitest";
import { addDays } from "../dates";
import { monthReviews, reviewMonths, type TradeRecord } from "../review";
import { trendStart } from "../trend";

// 每月回顧 月初是上個月最後一個有記錄的日子 這個月的月底用目前的總市值
// 日子都選在 10/14 以後 TREND_DAYS 是 60 或 90 天都還留著

const TODAY = "2026-12-12";

const SNAPSHOTS = [
  { day: "2026-10-30", investment: 225_400 },
  { day: "2026-10-31", investment: 226_000 },
  { day: "2026-11-15", investment: 230_000 },
  { day: "2026-11-30", investment: 241_820 },
  { day: "2026-12-05", investment: 250_000 },
  { day: "2026-12-11", investment: 255_000 },
];

const trade = (id: number, date: string, symbol: string | null, shares: number, amount: number, costChange: number): TradeRecord => ({ id, date, symbol, name: symbol && `${symbol} 的名稱`, shares, amount, costChange });

// 買進的 cost_change 是扣款 賣出的是負的移除成本
const TRADES = [
  trade(1, "2026-10-31", "0050", 10, 2_000, 2_000),
  trade(2, "2026-11-06", "006208", 45, 4_986, 4_986),
  trade(3, "2026-11-13", "2330", 20, 20_400, 20_400),
  trade(4, "2026-11-25", "00679B", -100, 2_555, -2_840),
  trade(5, "2026-12-07", "006208", 44, 4_995, 4_995),
  trade(6, "2026-12-09", "2330", -10, 10_853, -9_800),
  trade(7, "2026-12-10", "00878", 500, 11_165, 11_165),
];

const LIVE = { value: 258_235, date: "2026-12-11" };

const reviewOf = (month: string, input: Partial<Parameters<typeof monthReviews>[0]> = {}) =>
  monthReviews({ today: TODAY, snapshots: SNAPSHOTS, trades: TRADES, live: LIVE, ...input }).find((review) => review.month === month);

describe("reviewMonths：只到資料還在的月份", () => {
  it("最早的記錄是 10/30_10 月沒有上個月的記錄算不出月初，從 11 月看到這個月（舊的在前）", () => {
    expect(reviewMonths(TODAY, SNAPSHOTS)).toEqual(["2026-11", "2026-12"]);
  });

  it("圖的第一天以前的記錄（排程還沒清掉的）不算：跟 TREND_DAYS 一致", () => {
    const stale = [{ day: addDays(trendStart(TODAY), -1), investment: 1 }, { day: "2026-11-30", investment: 241_820 }];

    expect(reviewMonths(TODAY, stale)).toEqual(["2026-12"]);
  });

  it("還沒有任何記錄_只有這個月（月初寫沒有記錄）", () => {
    expect(reviewMonths(TODAY, [])).toEqual(["2026-12"]);
    expect(reviewMonths(TODAY, [{ day: "2026-12-03", investment: 100 }])).toEqual(["2026-12"]);
  });
});

describe("monthReviews：月初、月底、市值變化、淨買進與漲跌、已實現損益", () => {
  it("這個月：月初是 11/30 的 241,820，目前是總市值 258,235（收盤日 12/11），變化 +16,415", () => {
    expect(reviewOf("2026-12")).toMatchObject({
      current: true,
      start: { day: "2026-11-30", value: 241_820 },
      end: { day: "2026-12-11", value: 258_235 },
      change: 16_415,
    });
  });

  it("淨買進＝買進的扣款－賣出的入帳（4,995 + 11,165 − 10,853 = 5,307），漲跌＝變化－淨買進（11,108）", () => {
    expect(reviewOf("2026-12")).toMatchObject({ netBuy: 5_307, move: 11_108 });
  });

  it("已實現損益＝賣出金額－移除的成本（10,853 − 9,800 = +1,053），賣出 1 筆", () => {
    expect(reviewOf("2026-12")).toMatchObject({ realized: 1_053, sells: 1 });
  });

  it("買賣明細照成交日、新的在前；賣出那筆寫成本與已實現損益，買進沒有；股數一律寫正的", () => {
    expect(reviewOf("2026-12")?.trades).toEqual([
      { id: 7, date: "2026-12-10", side: "buy", symbol: "00878", name: "00878 的名稱", shares: 500, amount: 11_165, cost: null, realized: null },
      { id: 6, date: "2026-12-09", side: "sell", symbol: "2330", name: "2330 的名稱", shares: 10, amount: 10_853, cost: 9_800, realized: 1_053 },
      { id: 5, date: "2026-12-07", side: "buy", symbol: "006208", name: "006208 的名稱", shares: 44, amount: 4_995, cost: null, realized: null },
    ]);
  });

  it("上個月：月初是 10/31 的 226,000（10/31 當天的買進已經在月初裡，不算淨買進），月底是 11/30 的 241,820", () => {
    expect(reviewOf("2026-11")).toMatchObject({
      current: false,
      start: { day: "2026-10-31", value: 226_000 },
      end: { day: "2026-11-30", value: 241_820 },
      change: 15_820,
      // 4,986 + 20,400 − 2,555
      netBuy: 22_831,
      move: -7_011,
      // 2,555 − 2,840
      realized: -285,
      sells: 1,
    });
    expect(reviewOf("2026-11")?.trades.map((item) => item.id)).toEqual([4, 3, 2]);
  });

  it("上個月最後一個有記錄的日子不是月底（10/20）_月初照那天，10/21 之後的買賣算進淨買進，明細只列這個月的", () => {
    const snapshots = [{ day: "2026-10-20", investment: 220_000 }, ...SNAPSHOTS.filter((snapshot) => snapshot.day >= "2026-11-01")];
    const trades = [trade(8, "2026-10-25", "0050", 15, 3_000, 3_000), ...TRADES.filter((item) => item.date >= "2026-11-01")];

    const review = reviewOf("2026-11", { snapshots, trades });

    expect(review).toMatchObject({ start: { day: "2026-10-20", value: 220_000 }, change: 21_820, netBuy: 25_831, move: -4_011 });
    expect(review?.trades.map((item) => item.id)).toEqual([4, 3, 2]);
  });

  it("股價讀不到（live 是 null）_這個月的目前市值寫不出來，變化與漲跌也是 null；淨買進與已實現損益照算", () => {
    expect(reviewOf("2026-12", { live: null })).toMatchObject({ end: null, change: null, move: null, netBuy: 5_307, realized: 1_053 });
  });

  it("還沒有任何記錄_這個月沒有月初，變化與漲跌是 null，淨買進照這個月的買賣算", () => {
    expect(monthReviews({ today: TODAY, snapshots: [], trades: TRADES, live: LIVE })).toMatchObject([{ month: "2026-12", start: null, change: null, move: null, netBuy: 5_307 }]);
  });

  it("沒有賣出_已實現損益是 0、賣出 0 筆", () => {
    expect(reviewOf("2026-12", { trades: TRADES.filter((item) => item.shares > 0) })).toMatchObject({ realized: 0, sells: 0 });
  });

  it("持股刪掉的買賣也算（代號與名稱是 null）：賣光後刪掉那一檔，已實現損益不會不見", () => {
    const review = reviewOf("2026-12", { trades: [trade(9, "2026-12-03", null, -5, 1_500, -1_000)] });

    expect(review).toMatchObject({ realized: 500, sells: 1, netBuy: -1_500 });
    expect(review?.trades[0]).toMatchObject({ symbol: null, name: null, side: "sell" });
  });

  it("定期定額先扣 5,000、成交 4,916（多的 84 交割日退回）_淨買進與明細的金額照成交的 4,916", () => {
    const review = reviewOf("2026-12", { trades: [trade(10, "2026-12-07", "006208", 44, 5_000, 4_916)] });

    expect(review).toMatchObject({ netBuy: 4_916 });
    expect(review?.trades[0]).toMatchObject({ side: "buy", amount: 4_916 });
  });
});
