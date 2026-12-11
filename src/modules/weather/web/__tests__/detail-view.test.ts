import { describe, expect, it } from "vitest";
import { forecastWith, hourPoint, NO_DETAILS, weekDay } from "../../dev/fixtures";
import { adviceRows, chartPoints, clothing, nowView, summaryText } from "../detail-view";

/** 台北時間 10/19 早上 7 點 現在這一段是今天白天 下一段是今晚 */
const MORNING = new Date("2026-10-18T23:00:00.000Z");
const TAIPEI = 8 * 3600;

describe("右邊的建議清單", () => {
  it("穿著照今天的最低溫：10 度以下厚外套、16 度以下外套、21 度以下薄外套、其他短袖", () => {
    expect([10, 11, 16, 17, 21, 22].map(clothing)).toEqual(["厚外套", "外套", "外套", "薄外套", "薄外套", "短袖就好"]);
  });

  it("台灣的帶傘跟首頁卡片一樣看現在這一段與下一段，寫最高的那一段", () => {
    const rows = adviceRows({ forecast: forecastWith([20, 70]), today: weekDay("2026-10-19", { low: 21, high: 28 }), air: undefined, now: MORNING });

    expect(rows.map((row) => [row.title, row.text])).toEqual([
      ["帶傘", "要帶，今晚降雨 70%"],
      ["穿著", "薄外套，今天 21° 到 28°"],
    ]);
  });

  it("國外沒有 12 小時的時段，照今天的降雨機率用同樣的門檻（50% 帶傘、30% 折傘）", () => {
    const text = (rain: number) => adviceRows({ forecast: null, today: weekDay("2026-10-19", { rain }), air: undefined, now: MORNING })[0].text;
    expect([text(50), text(30), text(29)]).toEqual(["要帶，今天降雨 50%", "帶把折傘，今天降雨 30%", "不用，今天降雨 29%"]);
  });

  it("紫外線、空氣、風與濕度、日出日落；讀不到的那一列不畫", () => {
    const details = { ...NO_DETAILS, uv: 8, humidity: 78, wind: { direction: "東北風", level: 3, speed: null, gust: null }, sunrise: "06:21", sunset: "17:05" };
    const air = { level: "對敏感族群不健康", aqi: 121, site: "前金", time: null, warn: true, pm25: null, pm10: null, o3: null, pollutant: null, stations: [] };
    const rows = adviceRows({ forecast: null, today: weekDay("2026-10-19", { rain: null, low: null, details }), air, now: MORNING });

    expect(rows.map((row) => [row.title, row.text, row.art])).toEqual([
      ["防曬", "10 到 14 點避免外出，紫外線 8 過量級", "sunglasses"],
      ["空氣", "AQI 121 對敏感族群不健康，少在戶外久待", "mask"],
      ["風", "東北風 3 級，濕度 78%", "wind"],
      ["日照", "06:21 日出，17:05 日落", "sunrise"],
    ]);
  });

  it("台灣沒有日出日落，改寫體感的範圍與舒適度", () => {
    const details = { ...NO_DETAILS, feelsLow: 22, feelsHigh: 31, comfort: "舒適至悶熱" };
    const rows = adviceRows({ forecast: null, today: weekDay("2026-10-19", { rain: null, low: null, details }), air: null, now: MORNING });
    expect(rows.map((row) => [row.title, row.text])).toEqual([["體感", "22° 到 31°，舒適至悶熱"]]);
  });
});

describe("一句話的摘要", () => {
  it("台灣照預報的現在這一段與下一段", () => {
    expect(summaryText({ forecast: forecastWith([20, 70]), days: [], now: MORNING })).toBe("今天白天多雲，降雨機率 20%；今晚多雲，降雨機率 70%。");
  });

  it("國外照今天與明天的天氣與高低溫；都讀不到時不寫", () => {
    expect(summaryText({ forecast: null, days: [weekDay("2026-10-19", { weather: "陰", low: 7, high: 14 }), weekDay("2026-10-20", { weather: "晴", low: 5, high: 12 })], now: MORNING })).toBe("今天陰，7° 到 14°；明天晴，5° 到 12°。");
    expect(summaryText({ forecast: null, days: [], now: MORNING })).toBeNull();
  });
});

describe("現在的大數字", () => {
  it("有每小時就用這個小時的溫度與體感；過去的小時不算", () => {
    const hours = [hourPoint("2026-10-19T06:00", { temperature: 20 }), hourPoint("2026-10-19T07:00", { temperature: 23, feels: 25 }), hourPoint("2026-10-19T08:00", { temperature: 24 })];
    expect(nowView({ hours, forecast: forecastWith([20, 70]), today: weekDay("2026-10-19", { low: 21, high: 28 }), now: MORNING, utcOffsetSeconds: TAIPEI })).toMatchObject({ temperature: 23, feels: 25, weather: "多雲", range: "21° 到 28°" });
  });

  it("還沒有每小時時用預報這一段的（白天寫最高）", () => {
    expect(nowView({ hours: [], forecast: forecastWith([20, 70], { maxTemp: 28 }), today: undefined, now: MORNING, utcOffsetSeconds: TAIPEI })).toMatchObject({ temperature: 28, feels: null, range: null });
  });
});

describe("接下來 36 小時的圖", () => {
  it("每小時一點的挑隔三小時的，最多 13 點；三小時一點的照原樣", () => {
    const hourly = Array.from({ length: 48 }, (_, i) => hourPoint(new Date(Date.UTC(2026, 9, 19, 7 + i)).toISOString().slice(0, 16)));
    const points = chartPoints(hourly, MORNING, TAIPEI);

    expect(points).toHaveLength(13);
    expect(points.slice(0, 3).map((point) => point.clock)).toEqual(["07時", "10時", "13時"]);

    const threeHourly = ["2026-10-19T08:00", "2026-10-19T11:00", "2026-10-19T14:00"].map((time) => hourPoint(time));
    expect(chartPoints(threeHourly, MORNING, TAIPEI).map((point) => point.clock)).toEqual(["08時", "11時", "14時"]);
  });
});
