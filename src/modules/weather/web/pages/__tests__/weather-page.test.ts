import { Suspense, isValidElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { taipeiDateKey } from "@/core/time";
import { TEST_SESSION, requireSession } from "@/dev/session-stub";
import { stubWeatherEnv } from "@/dev/test-env";
import { markup, mocksOf, textOf } from "@/dev/test-helpers";
import type { WeatherPlace } from "../../../data/schema";
import { forecastWith, hourPoint, weekDay } from "../../../dev/fixtures";

stubWeatherEnv();
vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../../service/cached", { spy: true });
vi.mock("../../../service/weather", { spy: true });
vi.mock("@/core/ui/toast", () => import("@/dev/toast-stub"));
// 換頁後捲不捲動不會寫進 HTML 標在連結上才驗得到
vi.mock("next/link", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/link")>();
  const { createElement } = await import("react");
  const Link = (props: Parameters<typeof actual.default>[0]) => createElement(actual.default, { ...props, "data-scroll": String(props.scroll ?? true) } as typeof props);
  return { ...actual, default: Link };
});

const cached = mocksOf(await import("../../../service/cached"), "cachedSettings", "cachedPlaces", "cachedForecasts", "cachedCountyWeek", "cachedCountyHours", "cachedWorldWeek", "cachedStations", "cachedTaiwanWarnings");
const keys = mocksOf(await import("../../../service/weather"), "weatherKeys");
const { WeatherPageBody } = await import("../weather-page");
const { WeekWithHours, NowWithHours, ChartWithHours } = await import("../../components/place-detail");
const { PlaceChips } = await import("../../components/place-chips");

const page = async (place?: string) => (await WeatherPageBody({ searchParams: Promise.resolve({ place }) })) as ReactElement;
const html = async (place?: string) => markup(await page(place));
const RAIN = [weekDay(taipeiDateKey(new Date()), { weather: "短暫雨", high: 20, low: 15, rain: 70 })];
const world = (id: number, name: string, country: string, latitude: number, longitude: number, timezone = "Asia/Tokyo") =>
  ({ id, userId: TEST_SESSION.id, kind: "world", name, country, latitude, longitude, timezone, createdAt: new Date(), sortOrder: id }) satisfies WeatherPlace;
const TOKYO = world(7, "東京", "jp", 35.6895, 139.6917);
const SEOUL = world(8, "首爾", "kr", 37.5665, 126.978, "Asia/Seoul");
/** 台北時間 10/19 早上 7 點 跟假預報的時段對得上 */
const MORNING = new Date("2026-10-18T23:00:00.000Z");

/** 地圖上某個縣市的連結 */
const countyLink = (body: string, county: string) => body.match(new RegExp(`<a[^>]*aria-label="${county}[^"]*"[^>]*>`))?.[0] ?? "";

beforeEach(() => {
  requireSession.mockReset().mockResolvedValue(TEST_SESSION);
  cached.cachedSettings.mockReset().mockResolvedValue({ county: "臺北市", rainAlert: true, warningAlert: true });
  cached.cachedPlaces.mockReset().mockResolvedValue([]);
  cached.cachedForecasts.mockReset().mockResolvedValue({ 臺北市: forecastWith([70, 40]), 臺中市: forecastWith([10, 0], { minTemp: 20, maxTemp: 31 }, "臺中市") });
  cached.cachedCountyWeek.mockReset().mockResolvedValue(RAIN);
  cached.cachedCountyHours.mockReset().mockResolvedValue(null);
  cached.cachedWorldWeek.mockReset().mockResolvedValue({ days: RAIN, hours: [], utcOffsetSeconds: 9 * 3600 });
  cached.cachedStations.mockReset().mockResolvedValue([]);
  cached.cachedTaiwanWarnings.mockReset().mockResolvedValue({});
  keys.weatherKeys.mockReset().mockReturnValue({ forecast: true, airQuality: true });
});

afterEach(() => vi.useRealTimers());

describe("全臺的地圖（使用者選的地圖版，照真的縣市邊界畫）", () => {
  it("22 個縣市都是連結；首頁的縣市連到 home，其他縣市用縣市名（沒存過也能看）", async () => {
    const body = await html();

    expect(body.match(/class="wx-area"/g)).toHaveLength(22);
    expect(countyLink(body, "臺北市")).toContain('href="/weather?place=home"');
    expect(countyLink(body, "臺中市")).toContain(`href="/weather?place=${encodeURIComponent("臺中市")}"`);
  });

  it("預設看首頁的縣市：右邊是它，地圖上它是目前選的那一塊", async () => {
    const body = await html();

    expect(body).toMatch(/<h2[^>]*id="wx-place"[^>]*>臺北市<\/h2>/);
    expect(countyLink(body, "臺北市")).toContain('aria-current="page"');
    expect(textOf(body)).not.toContain("回到臺北市");
  });

  it("點別的縣市：右邊換成它、讀它的一週預報，多一顆回到首頁的縣市", async () => {
    const body = await html("臺中市");

    expect(body).toMatch(/<h2[^>]*id="wx-place"[^>]*>臺中市<\/h2>/);
    expect(cached.cachedCountyWeek).toHaveBeenCalledWith("臺中市");
    expect(body).toMatch(/href="\/weather\?place=home"[^>]*>.*回到臺北市/);
  });

  it("全台的預報一次讀，地圖上的數字白天寫這一段的最高溫", async () => {
    vi.useFakeTimers({ now: MORNING, toFake: ["Date"] });
    const body = await html();

    expect(cached.cachedForecasts).toHaveBeenCalledOnce();
    expect(countyLink(body, "臺中市")).toContain('aria-label="臺中市 31°"');
    expect(textOf(body)).toContain("今天白天最高");
  });

  it("指標的分頁：溫度、降雨、空品、特報；沒設環境部的授權碼時沒有空品，也不讀空氣品質", async () => {
    expect(textOf(await html())).toMatch(/溫度降雨空品特報/);

    keys.weatherKeys.mockReturnValue({ forecast: true, airQuality: false });
    cached.cachedStations.mockClear();
    expect(textOf(await html())).not.toContain("空品");
    expect(cached.cachedStations).not.toHaveBeenCalled();
  });
});

describe("右邊選到的地方", () => {
  it("還在生效的特報一則一行寫結束時間；讀不到時說暫時無法讀取", async () => {
    vi.useFakeTimers({ now: MORNING, toFake: ["Date"] });
    cached.cachedTaiwanWarnings.mockResolvedValue({ 臺北市: [{ label: "大雨特報", severe: false, end: "2026-10-19T12:00:00.000Z" }] });
    expect(textOf(await html())).toContain("大雨特報，到 20:00");

    cached.cachedTaiwanWarnings.mockResolvedValue(null);
    expect(textOf(await html())).toContain("天氣特報暫時無法讀取");
  });

  it("建議一列一件：帶傘跟首頁卡片一樣看現在這一段與下一段", async () => {
    vi.useFakeTimers({ now: MORNING, toFake: ["Date"] });
    const body = textOf(await html());

    expect(body).toContain("帶傘要帶，今天白天降雨 70%");
  });

  it("半夜打開：氣象署的第一段還是昨晚，一週從真的今天開始", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-07T03:20:00+08:00"), toFake: ["Date"] });
    cached.cachedCountyWeek.mockResolvedValue([
      weekDay("2026-11-06", { weather: "陰", high: 19, low: 15, rain: 80 }),
      weekDay("2026-11-07", { weather: "晴", high: 28, low: 21, rain: 10 }),
      weekDay("2026-11-08", { weather: "多雲", high: 26, low: 20, rain: 20 }),
    ]);
    const body = textOf(await html());

    expect(body).toContain("今天 21° 到 28°");
    expect(body).not.toContain("80%");
  });

  it("預報讀不到時照樣有地圖與名稱，寫暫時無法讀取", async () => {
    cached.cachedCountyWeek.mockResolvedValue(null);
    cached.cachedForecasts.mockResolvedValue(null);
    const body = textOf(await html());

    expect(body).toContain("臺北市");
    expect(body).toContain("一週預報暫時無法讀取");
  });
});

describe("國外的城市（地圖換成那一區，也畫國界）", () => {
  beforeEach(() => {
    cached.cachedPlaces.mockResolvedValue([TOKYO, SEOUL]);
  });

  it("選了東京：標題寫日本、有回到全臺；同一區的首爾也標在地圖上；只有溫度與降雨", async () => {
    const body = await html("7");
    const text = textOf(body);

    expect(body).toMatch(/<h1[^>]*>日本<\/h1>/);
    expect(body).toContain('aria-label="東京');
    expect(body).toContain('aria-label="首爾');
    expect(text).toContain("全臺");
    expect(text).toMatch(/溫度降雨/);
    expect(text).not.toContain("空品");
    expect(body).toContain(">日本</text>");
  });

  it("國外沒有空氣品質與特報，不讀台灣的特報給它", async () => {
    const text = textOf(await html("7"));

    expect(text).not.toContain("天氣特報暫時無法讀取");
    expect(text).not.toContain("AQI");
  });

  it("以前用英文搜尋加的城市照常能用（不在內建清單）", async () => {
    cached.cachedPlaces.mockResolvedValue([world(9, "Seattle, United States", "us", 47.6, -122.3, "America/Los_Angeles")]);

    expect(textOf(await html("9"))).toContain("Seattle, United States");
  });
});

describe("我的城市", () => {
  it("首頁的縣市排第一個，每顆連到那個城市", async () => {
    cached.cachedPlaces.mockResolvedValue([TOKYO]);
    const row = (await html()).match(/<nav[^>]*aria-label="我的城市".*?<\/nav>/)?.[0] ?? "";

    expect(textOf(row).indexOf("臺北市")).toBeLessThan(textOf(row).indexOf("東京"));
    expect(row).toContain('href="/weather?place=7"');
  });

  it("城市再多管理鈕都看得到：放在會橫向捲動的那一排外面", async () => {
    cached.cachedPlaces.mockResolvedValue([TOKYO, SEOUL]);
    const body = await html();
    const row = body.match(/<nav[^>]*aria-label="我的城市".*?<\/nav>/)?.[0] ?? "";

    expect(textOf(row)).toContain("東京");
    expect(textOf(row)).not.toContain("管理");
    expect(textOf(body)).toContain("管理");
  });

  it("地圖上點的縣市已經存過：亮那一顆膠囊，不另外多一個", async () => {
    cached.cachedPlaces.mockResolvedValue([{ ...TOKYO, id: 5, kind: "county", name: "高雄市", country: null, latitude: null, longitude: null, timezone: null }]);
    const body = await html("高雄市");

    const chip = body.match(/<a[^>]*href="\/weather\?place=5"[^>]*>/)?.[0] ?? "";
    expect(chip).toContain('aria-current="page"');
  });
});

describe("換城市不跳回頁面最上面（使用者要的）", () => {
  const placeLinks = (body: string) => [...body.matchAll(/<a[^>]*href="\/weather\?place=[^"]*"[^>]*>/g)].map((match) => match[0]);

  it("全臺地圖的縣市與外島小框、我的城市、回到首頁的縣市都留在原本捲到的位置", async () => {
    cached.cachedPlaces.mockResolvedValue([TOKYO]);
    const links = placeLinks(await html("臺中市"));

    expect(links.length).toBeGreaterThan(22);
    for (const link of links) expect(link).toContain('data-scroll="false"');
  });

  it("國外地圖的釘子與回到全臺也一樣", async () => {
    cached.cachedPlaces.mockResolvedValue([TOKYO, SEOUL]);
    const links = placeLinks(await html("7"));

    expect(links.some((link) => link.includes('aria-label="首爾'))).toBe(true);
    expect(links.filter((link) => link.includes('href="/weather?place=home"')).length).toBeGreaterThanOrEqual(2);
    for (const link of links) expect(link).toContain('data-scroll="false"');
  });
});

describe("一週預報點開看每小時", () => {
  const NEXT_DAYS = "2099-01-01";
  const future = [hourPoint(`${NEXT_DAYS}T09:00`, { temperature: 20, rain: 30, weather: "晴" })];
  const days = [...RAIN, { ...RAIN[0], date: NEXT_DAYS }];
  const buttons = (body: string) => body.match(/<button/g)?.length ?? 0;
  const now = new Date();

  it("國外的每小時跟一週預報同一個回應 不用多問一次", async () => {
    await WeekWithHours({ county: null, week: { days, hours: future, utcOffsetSeconds: 0 }, now });

    expect(cached.cachedCountyHours).not.toHaveBeenCalled();
  });

  it("台灣另外讀氣象署 有每小時的那天才能點開", async () => {
    cached.cachedCountyHours.mockResolvedValue(future);
    const body = markup(await WeekWithHours({ county: "臺北市", week: { days, hours: null, utcOffsetSeconds: 8 * 3600 }, now }));

    expect(cached.cachedCountyHours).toHaveBeenCalledWith("臺北市");
    expect(buttons(body)).toBe(1);
  });

  it("讀不到每小時時一週預報照常 只是不能點開", async () => {
    const body = markup(await WeekWithHours({ county: "臺北市", week: { days: RAIN, hours: null, utcOffsetSeconds: 8 * 3600 }, now }));

    expect(buttons(body)).toBe(0);
    expect(textOf(body)).toContain("70%");
  });
});

describe("切換城市", () => {
  // React 換頁時會等畫面上已經出現的區塊讀完 key 跟著城市換 才會先顯示載入中
  type Boundary = { key: string | null; section: unknown };
  function boundaries(node: unknown): Boundary[] {
    if (Array.isArray(node)) return node.flatMap(boundaries);
    if (!isValidElement<{ children?: unknown }>(node)) return [];
    if (typeof node.type === "function" && node.type.name === "PlaceDetail") return boundaries((node.type as (props: unknown) => unknown)(node.props));
    const inner = boundaries(node.props.children);
    if (node.type !== Suspense) return inner;
    const child = node.props.children;
    return [{ key: node.key, section: isValidElement(child) ? child.type : null }, ...inner];
  }
  const keyOf = (found: Boundary[], section: unknown) => found.find((entry) => entry.section === section)?.key;

  it("現在的溫度、一週的每小時與 36 小時的圖跟著城市換成新的區塊：點了別的縣市不用等它們讀完，先顯示載入中", async () => {
    const taipei = boundaries(await page());
    const taichung = boundaries(await page("臺中市"));

    for (const section of [NowWithHours, WeekWithHours, ChartWithHours]) {
      expect(keyOf(taipei, section), section.name).toBeDefined();
      expect(keyOf(taichung, section), section.name).not.toBe(keyOf(taipei, section));
    }
  });

  it("我的城市那一排不跟著換（不在跟著城市換的區塊裡）", async () => {
    expect(boundaries(await page()).some((entry) => entry.section === PlaceChips)).toBe(false);
  });
});
