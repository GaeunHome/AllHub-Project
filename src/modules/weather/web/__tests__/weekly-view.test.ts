import { describe, expect, it } from "vitest";
import { hourPoint, weekDay } from "../../dev/fixtures";
import { hourColumns, weekRows } from "../weekly-view";

const day = (date: string, low: number | null, high: number | null, weather: string | null = "晴", rain: number | null = 10) => weekDay(date, { weather, high, low, rain });

describe("weekRows：一週的溫度條", () => {
  it("位置照這一週最低到最高的比例 10 到 20 度時 15 度在正中間", () => {
    const rows = weekRows([day("2026-11-05", 10, 20), day("2026-11-06", 15, 15)]);

    expect(rows[0]).toMatchObject({ left: 0, right: 0 });
    expect(rows[1]).toMatchObject({ left: 50, right: 50 });
  });

  it("第一天寫今天 其他寫星期 2026-11-06 是星期五", () => {
    expect(weekRows([day("2026-11-05", 10, 20), day("2026-11-06", 10, 20)]).map((row) => row.label)).toEqual(["今天", "星期五"]);
  });

  it("每天溫度都一樣 不會除以零", () => {
    expect(weekRows([day("2026-11-05", 15, 15)])[0]).toMatchObject({ left: 0, right: 0 });
  });

  it("讀不到溫度的那天撐滿 不是 NaN", () => {
    expect(weekRows([day("2026-11-05", null, null), day("2026-11-06", 10, 20)])[0]).toMatchObject({ left: 0, right: 0 });
  });

  it("圖示照天氣", () => {
    expect(weekRows([day("2026-11-05", 10, 20, "短暫雨")])[0].art).toBe("rain");
  });
});

describe("hourColumns：照日期分開的每小時", () => {
  it("每一天各一組，寫出幾點，晚上的晴天是月亮", () => {
    const columns = hourColumns([
      hourPoint("2026-11-07T14:00", { temperature: 22, rain: 10, weather: "晴" }),
      hourPoint("2026-11-07T20:00", { temperature: 19, weather: "晴" }),
      hourPoint("2026-11-08T05:00", { temperature: 16, rain: 0, weather: "晴" }),
    ]);

    expect(Object.keys(columns)).toEqual(["2026-11-07", "2026-11-08"]);
    expect(columns["2026-11-07"].map(({ clock, art }) => [clock, art])).toEqual([["14:00", "sun"], ["20:00", "moon"]]);
    expect(columns["2026-11-08"][0].art).toBe("moon");
  });
});
