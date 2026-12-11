import { describe, expect, it } from "vitest";
import { forecastWith } from "../../dev/fixtures";
import type { Station } from "../../lib/aqi";
import { bucketsOf, countyFigure, liftScale, periodHeading, regionMap, shortCounty, taiwanMap, type Figure } from "../map-view";

/** 台北時間 10/19 早上 7 點 現在這一段是今天白天 */
const MORNING = new Date("2026-10-18T23:00:00.000Z");
/** 台北時間 10/19 晚上 9 點 現在這一段是今晚 */
const EVENING = new Date("2026-10-19T13:00:00.000Z");

const station = (county: Station["county"], aqi: number): Station => ({ county, site: `${county}站`, aqi, publishedAt: null, pm25: null, pm10: null, o3: null, pollutant: null });
const figure = (overrides: Partial<Figure>): Figure => ({ temperature: null, weather: null, art: null, rain: null, aqi: null, warning: null, ...overrides });

describe("地圖上每個縣市的數字", () => {
  it("白天的時段寫最高溫、晚上的時段寫最低溫；降雨是現在這一段的機率", () => {
    const forecast = forecastWith([70, 40], { minTemp: 21, maxTemp: 28 });

    expect(countyFigure("臺北市", forecast, null, null, MORNING)).toMatchObject({ temperature: 28, rain: 70, weather: "多雲" });
    expect(countyFigure("臺北市", forecast, null, null, EVENING)).toMatchObject({ temperature: 21, rain: 40 });
  });

  it("標題旁寫現在是哪一段、寫的是最高還是最低", () => {
    expect(periodHeading({ 臺北市: forecastWith([70, 40]) }, MORNING)).toBe("今天白天最高");
    expect(periodHeading({ 臺北市: forecastWith([70, 40]) }, EVENING)).toBe("今晚最低");
    expect(periodHeading(null, MORNING)).toBeNull();
  });

  it("空品照縣市最差的測站；特報有警報算 severe、只有特報算 normal，已經結束的不算", () => {
    const stations = [station("高雄市", 42), station("高雄市", 121), station("臺北市", 30)];
    const warnings = [
      { label: "大雨特報", severe: false, end: "2026-10-19T12:00:00.000Z" },
      { label: "颱風警報", severe: true, end: "2026-10-18T22:00:00.000Z" },
    ];

    expect(countyFigure("高雄市", null, stations, warnings, MORNING)).toMatchObject({ aqi: 121, warning: "normal", temperature: null });
    expect(countyFigure("臺北市", null, stations, [{ label: "颱風警報", severe: true, end: null }], MORNING)).toMatchObject({ aqi: 30, warning: "severe" });
    expect(countyFigure("臺北市", null, stations, warnings, EVENING).warning).toBeNull();
  });

  it("顏色的級數：溫度照 0、10、16、20、24、27、30、34 度分級，降雨每 20% 一級，空品照環境部的六級", () => {
    expect([-3, 0, 9, 16, 23, 24, 29, 30, 34, 40].map((temperature) => bucketsOf(figure({ temperature })).temperature)).toEqual([0, 1, 1, 3, 4, 5, 6, 7, 8, 8]);
    expect([0, 19, 20, 59, 60, 100].map((rain) => bucketsOf(figure({ rain })).rain)).toEqual([0, 0, 1, 2, 3, 4]);
    expect([50, 51, 100, 101, 151, 201, 301].map((aqi) => bucketsOf(figure({ aqi })).aqi)).toEqual([0, 1, 1, 2, 3, 4, 5]);
    expect(bucketsOf(figure({})).temperature).toBeNull();
  });
});

describe("臺灣的地圖", () => {
  it("22 個縣市從北到南照縣市清單排，連結到各自的網址，首頁的縣市標出來", () => {
    const map = taiwanMap({}, "臺中市", (county) => `/weather?place=${county}`);

    expect(map.counties).toHaveLength(22);
    expect(map.counties.slice(0, 3).map((item) => item.county)).toEqual(["臺北市", "新北市", "基隆市"]);
    expect(map.counties.find((item) => item.county === "臺中市")).toMatchObject({ home: true, href: "/weather?place=臺中市" });
    expect(map.counties.filter((item) => item.home)).toHaveLength(1);
  });

  it("名字去掉縣市；新竹、嘉義的縣與市都留著才分得出來", () => {
    expect(["臺北市", "宜蘭縣", "新竹市", "新竹縣", "嘉義市"].map((county) => shortCounty(county as never))).toEqual(["臺北", "宜蘭", "新竹市", "新竹縣", "嘉義市"]);
  });

  it("浮起來放大多少：使用者覺得太浮誇，最多 1.22 倍、最少 1.02 倍，中間照 28 除以寬高", () => {
    expect([10, 23, 25, 28, 56, 400].map(liftScale)).toEqual([1.22, 1.22, 1.12, 1.02, 1.02, 1.02]);
  });

  it("太小的縣市（臺北、基隆、新竹市、嘉義市）字拉到海上，其他的寫在縣市裡；拉到海上的與離島的字都算寫在海上（深色字，降雨多時也不會變白看不到）", () => {
    const map = taiwanMap({}, null, () => "");
    expect(map.counties.filter((item) => item.callout !== null).map((item) => item.county)).toEqual(["臺北市", "基隆市", "新竹市", "嘉義市"]);
    expect(map.counties.filter((item) => item.onSea).map((item) => item.county)).toEqual(["臺北市", "基隆市", "新竹市", "嘉義市", "澎湖縣", "金門縣", "連江縣"]);
  });
});

describe("國外的地圖", () => {
  const place = (key: string, name: string, country: string, longitude: number, latitude: number) => ({ key, name, country, longitude, latitude, href: `/weather?place=${key}`, figure: figure({ temperature: 10 }) });
  const TOKYO = place("1", "東京", "jp", 139.6917, 35.6895);
  const SEOUL = place("2", "首爾", "kr", 126.978, 37.5665);
  const BANGKOK = place("3", "曼谷", "th", 100.5018, 13.7563);

  it("畫選到的城市所在的區域，同一區的我的城市都標出來，別區的不標", () => {
    const map = regionMap(TOKYO, [TOKYO, SEOUL, BANGKOK]);

    expect(map.region).toBe("east-asia");
    expect(map.pins.map((pin) => pin.name)).toEqual(["東京", "首爾"]);
  });

  it("我的城市所在的國家畫深一點（日本、韓國），旁邊的國家不畫深", () => {
    const map = regionMap(TOKYO, [TOKYO, SEOUL]);
    expect(map.countries.filter((country) => country.mine)).toHaveLength(2);
  });

  it("內建清單裡還沒加的城市標位置；已經加的、離我的城市太近的（大阪旁的京都）不標", () => {
    const OSAKA = place("4", "大阪", "jp", 135.5023, 34.6937);
    const names = regionMap(TOKYO, [TOKYO, OSAKA]).references.map((city) => city.name);

    expect(names).toEqual(expect.arrayContaining(["札幌", "福岡", "首爾", "釜山"]));
    expect(names).not.toContain("東京");
    expect(names).not.toContain("京都");
  });

  it("國名寫在那一區（東亞有日本、韓國）；壓在我的城市的釘子上時不寫（曼谷就在泰國兩個字上）", () => {
    expect(regionMap(TOKYO, [TOKYO]).labels.map((label) => label.name)).toEqual(expect.arrayContaining(["日本", "韓國"]));
    expect(regionMap(BANGKOK, [BANGKOK]).labels.map((label) => label.name)).not.toContain("泰國");
  });
});
