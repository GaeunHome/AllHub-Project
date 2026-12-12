import { describe, expect, it } from "vitest";
import { holdingAllocation } from "../allocation";

const holding = (symbol: string, name: string, value: number, values: { shares?: number; priced?: boolean } = {}) => ({ symbol, name, value, shares: values.shares ?? 100, priced: values.priced ?? true });

// 樣稿的五檔 合計 258,235
const MOCK = [
  holding("0050", "元大台灣50", 39_160),
  holding("006208", "富邦台50", 112_350),
  holding("2330", "台積電", 54_250),
  holding("00679B", "元大美債20年", 7_515),
  holding("00878", "國泰永續高股息", 44_960),
];

describe("持股配置：啟用中的證券帳戶的持股合起來照市值", () => {
  it("每檔一列照市值由大到小，百分比是佔持股市值、到小數一位（112,350 ÷ 258,235 是 43.5%）", () => {
    const allocation = holdingAllocation(MOCK);

    expect(allocation).toMatchObject({ priced: true, total: 258_235 });
    expect(allocation?.priced && allocation.rows.map((row) => [row.symbol, row.value, row.percent])).toEqual([
      ["006208", 112_350, 43.5],
      ["2330", 54_250, 21],
      ["00878", 44_960, 17.4],
      ["0050", 39_160, 15.2],
      ["00679B", 7_515, 2.9],
    ]);
  });

  it("代號 00 開頭的算 ETF（含 00679B 這類債券 ETF），其他是個股；上面的長條先 ETF 再個股", () => {
    const allocation = holdingAllocation(MOCK);

    // ETF 112,350 + 44,960 + 39,160 + 7,515 = 203,985 是 79.0% 個股 54,250 是 21.0%
    expect(allocation?.priced && allocation.groups).toEqual([
      { kind: "etf", value: 203_985, percent: 79 },
      { kind: "stock", value: 54_250, percent: 21 },
    ]);
    expect(allocation?.priced && allocation.rows.map((row) => [row.symbol, row.kind])).toEqual([
      ["006208", "etf"],
      ["2330", "stock"],
      ["00878", "etf"],
      ["0050", "etf"],
      ["00679B", "etf"],
    ]);
  });

  it("站長的決定：只提醒個股，單一個股超過四成才標出來；ETF 超過四成不提醒", () => {
    // 台積電 60,000 ÷ 100,000 是 60% 富邦台50 40,000 是 40%
    const allocation = holdingAllocation([holding("2330", "台積電", 60_000), holding("006208", "富邦台50", 40_000)]);
    const etfHeavy = holdingAllocation([holding("006208", "富邦台50", 90_000), holding("2330", "台積電", 10_000)]);

    expect(allocation?.priced && allocation.rows.map((row) => [row.symbol, row.concentrated])).toEqual([
      ["2330", true],
      ["006208", false],
    ]);
    expect(etfHeavy?.priced && etfHeavy.rows.every((row) => !row.concentrated)).toBe(true);
  });

  it("剛好四成不算超過；照寫出來的百分比判斷（40.04% 寫成 40.0%，不提醒），40.05% 寫成 40.1% 才提醒", () => {
    const exactly = holdingAllocation([holding("2330", "台積電", 40_000), holding("0050", "元大台灣50", 60_000)]);
    const below = holdingAllocation([holding("2330", "台積電", 40_040), holding("0050", "元大台灣50", 59_960)]);
    const above = holdingAllocation([holding("2330", "台積電", 40_050), holding("0050", "元大台灣50", 59_950)]);

    expect(exactly?.priced && exactly.rows.find((row) => row.symbol === "2330")).toMatchObject({ percent: 40, concentrated: false });
    expect(below?.priced && below.rows.find((row) => row.symbol === "2330")).toMatchObject({ percent: 40, concentrated: false });
    expect(above?.priced && above.rows.find((row) => row.symbol === "2330")).toMatchObject({ percent: 40.1, concentrated: true });
  });

  it("同一檔放在兩個證券帳戶_合成一列（市值相加）", () => {
    const allocation = holdingAllocation([holding("0050", "元大台灣50", 30_000), holding("2330", "台積電", 50_000), holding("0050", "元大台灣50", 20_000)]);

    expect(allocation?.priced && allocation.rows.map((row) => [row.symbol, row.value, row.percent])).toEqual([
      ["0050", 50_000, 50],
      ["2330", 50_000, 50],
    ]);
  });

  it("只有 ETF_長條只有 ETF 一段（100%）", () => {
    const allocation = holdingAllocation([holding("0050", "元大台灣50", 30_000)]);

    expect(allocation?.priced && allocation.groups).toEqual([{ kind: "etf", value: 30_000, percent: 100 }]);
  });

  it("0 股的不列（賣光了留著的那一列），全部都是 0 股或沒有持股_null（整張不畫）", () => {
    const allocation = holdingAllocation([holding("2330", "台積電", 0, { shares: 0 }), holding("0050", "元大台灣50", 30_000)]);

    expect(allocation?.priced && allocation.rows.map((row) => row.symbol)).toEqual(["0050"]);
    expect(holdingAllocation([holding("2330", "台積電", 0, { shares: 0 })])).toBeNull();
    expect(holdingAllocation([])).toBeNull();
  });

  it("有一檔讀不到收盤價_不把成本當市值算比例，整張改寫股價暫時無法讀取（priced 是 false）", () => {
    expect(holdingAllocation([holding("0050", "元大台灣50", 30_000), holding("2330", "台積電", 50_000, { priced: false })])).toEqual({ priced: false });
  });
});
