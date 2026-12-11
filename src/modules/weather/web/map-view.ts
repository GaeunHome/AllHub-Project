import { aqiLevelIndex, countyAqi, type Station } from "../lib/aqi";
import { WORLD_CITIES } from "../lib/cities";
import { COUNTIES, type County } from "../lib/counties";
import { isNight, periodLabel, upcomingPeriods, type Forecast } from "../lib/forecast";
import { MAP_REGIONS, project, regionOf, TAIWAN_INSETS, type MapRegionId } from "../lib/map";
import { TAIWAN_SHAPES } from "../lib/maps/taiwan";
import { REGION_SHAPES } from "../lib/maps/world";
import { activeWarnings, type Warning } from "../lib/warnings";
import { weatherArt, type WeatherArt } from "./weather-view";

// 天氣頁的地圖 伺服器先算好形狀與每個地方的數字 畫面只負責上色與浮起來

export type MapMetric = "temperature" | "rain" | "aqi" | "warning";

/** 顏色分幾級 畫面照級數用 CSS 變數上色 淺色深色各一套 */
export type Buckets = { temperature: number | null; rain: number | null; aqi: number | null; warning: number | null };

/** 地圖上一個地方的數字 讀不到的是 null warning 是有沒有特報 有警報時是 severe */
export type Figure = { temperature: number | null; weather: string | null; art: WeatherArt | null; rain: number | null; aqi: number | null; warning: "severe" | "normal" | null };

/** 溫度每一級的下限 零下 0 10 16 20 24 27 30 34 */
const TEMPERATURE_FLOORS = [-Infinity, 0, 10, 16, 20, 24, 27, 30, 34];
const RAIN_FLOORS = [0, 20, 40, 60, 80];

const bucketOf = (floors: readonly number[], value: number | null) => (value === null ? null : floors.findLastIndex((floor) => value >= floor));

export function bucketsOf(figure: Figure): Buckets {
  return {
    temperature: bucketOf(TEMPERATURE_FLOORS, figure.temperature),
    rain: bucketOf(RAIN_FLOORS, figure.rain),
    aqi: figure.aqi === null ? null : aqiLevelIndex(figure.aqi),
    warning: figure.warning === "severe" ? 2 : figure.warning === "normal" ? 1 : 0,
  };
}

/**
 * 一個縣市一個數字 白天開始的時段寫最高 晚上開始的寫最低 跟那一段最有關的那個
 * 空品照縣市最差的測站 特報只算還沒結束的
 */
export function countyFigure(county: County, forecast: Forecast | null | undefined, stations: readonly Station[] | null | undefined, warnings: readonly Warning[] | null | undefined, now: Date): Figure {
  const [period] = forecast ? upcomingPeriods(forecast, now) : [];
  const night = period ? isNight(new Date(period.start)) : false;
  const active = warnings ? activeWarnings(warnings, now) : [];
  return {
    temperature: period ? ((night ? period.minTemp : period.maxTemp) ?? period.maxTemp ?? period.minTemp) : null,
    weather: period?.description ?? null,
    art: period ? weatherArt(period.description, night) : null,
    rain: period?.rain ?? null,
    aqi: stations ? (countyAqi(stations, county)?.aqi ?? null) : null,
    warning: active.some((warning) => warning.severe) ? "severe" : active.length > 0 ? "normal" : null,
  };
}

/** 現在是哪一段 例如今天白天 讀不到預報時是 null 各縣市的時段都一樣 看第一個讀得到的 */
export function currentPeriod(forecasts: Partial<Record<County, Forecast>> | null, now: Date): { label: string; night: boolean } | null {
  const forecast = forecasts && Object.values(forecasts).find((item) => item !== undefined);
  const [period] = forecast ? upcomingPeriods(forecast, now) : [];
  if (!period) return null;
  const start = new Date(period.start);
  return { label: periodLabel(start, now), night: isNight(start) };
}

/** 地圖標題旁寫現在是哪一段 數字是最高還是最低 */
export function periodHeading(forecasts: Partial<Record<County, Forecast>> | null, now: Date): string | null {
  const period = currentPeriod(forecasts, now);
  return period && `${period.label}${period.night ? "最低" : "最高"}`;
}

/** 小縣市塞不下字 拉到海上用細線連回去 位置照 lib/map.ts 的投影手調 anchor 是字靠哪一邊 */
const CALLOUTS: Partial<Record<County, { x: number; y: number; anchor: "start" | "middle" | "end" }>> = {
  臺北市: { x: 342, y: -6, anchor: "middle" },
  基隆市: { x: 428, y: 36, anchor: "start" },
  新竹市: { x: 234, y: 104, anchor: "end" },
  嘉義市: { x: 124, y: 341, anchor: "end" },
};

/** 這幾個縣市的字其實寫在海上 小島與左上角的小框 跟拉到海上的一樣用深色字描海的顏色 */
const SEA_LABELS: ReadonlySet<County> = new Set(["澎湖縣", "金門縣", "連江縣"]);

/** 地圖上的縣市名去掉縣市 新竹與嘉義縣市都有 留著才分得出來 */
export const shortCounty = (county: County): string => (/^(新竹|嘉義)/.test(county) ? county : county.slice(0, -1));

export type MapCounty = {
  county: County;
  short: string;
  d: string;
  label: readonly [number, number];
  callout: (typeof CALLOUTS)[County] | null;
  /** 字寫在海上 拉到海上的也算 */
  onSea: boolean;
  href: string;
  home: boolean;
  figure: Figure;
  buckets: Buckets;
  /** 浮起來時放大多少 小縣市多放大一點才看得出來 */
  scale: number;
};

/** 路徑的寬高取大的那個 浮起來時照它決定放大多少 */
function extentOf(d: string): number {
  const numbers = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const xs = numbers.filter((_, index) => index % 2 === 0);
  const ys = numbers.filter((_, index) => index % 2 === 1);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/** 使用者覺得太浮誇 最多放大 1.22 倍 大縣市幾乎不放大 */
export const liftScale = (extent: number): number => Math.round(Math.min(1.22, Math.max(1.02, 28 / extent)) * 100) / 100;

/** 上面多留一點給拉到海上的臺北 */
export const TAIWAN_VIEWBOX = `-14 -30 ${Math.round(TAIWAN_SHAPES.width + 40)} ${Math.round(TAIWAN_SHAPES.height + 38)}`;

export type TaiwanMapView = { kind: "taiwan"; viewBox: string; counties: MapCounty[]; insets: { county: County; x: number; y: number; width: number; height: number }[] };

export function taiwanMap(figures: Partial<Record<County, Figure>>, home: County | null, hrefOf: (county: County) => string): TaiwanMapView {
  const empty: Figure = { temperature: null, weather: null, art: null, rain: null, aqi: null, warning: null };
  const counties = TAIWAN_SHAPES.counties.map(({ county, d, label }) => {
    const figure = figures[county] ?? empty;
    return { county, short: shortCounty(county), d, label, callout: CALLOUTS[county] ?? null, onSea: county in CALLOUTS || SEA_LABELS.has(county), href: hrefOf(county), home: county === home, figure, buckets: bucketsOf(figure), scale: liftScale(extentOf(d)) };
  });
  // 照縣市清單的順序 鍵盤一個一個按過去時從北到南
  counties.sort((a, b) => COUNTIES.indexOf(a.county) - COUNTIES.indexOf(b.county));
  return { kind: "taiwan", viewBox: TAIWAN_VIEWBOX, counties, insets: TAIWAN_INSETS.map(({ county, box }) => ({ county, ...box })) };
}

/** 國外的一個城市 key 是網址上的 place */
export type MapPin = { key: string; name: string; x: number; y: number; href: string; figure: Figure; buckets: Buckets };

export type RegionMapView = {
  kind: "region";
  region: MapRegionId;
  viewBox: string;
  countries: { d: string; mine: boolean }[];
  labels: { name: string; x: number; y: number; size: number }[];
  pins: MapPin[];
  /** 內建清單裡還沒加的城市 只標位置 離我的城市太近的不畫 字才不會疊在一起 */
  references: { name: string; x: number; y: number }[];
};

type PinPlace = { key: string; name: string; country: string | null; latitude: number; longitude: number; href: string; figure: Figure };

/** 國名的字照周圍有多少空間放大縮小 */
const labelSize = (room: number) => Math.round(Math.max(11, Math.min(17, room / 2.2)));

const NEAR = 34;

/** 選到的城市在哪個區域就畫哪一張 同一區的其他城市一起標 */
export function regionMap(selected: Pick<PinPlace, "latitude" | "longitude">, places: readonly PinPlace[]): RegionMapView {
  const region = regionOf(selected.longitude, selected.latitude);
  const frame = MAP_REGIONS[region];
  const shapes = REGION_SHAPES[region];
  const inRegion = places.filter((place) => regionOf(place.longitude, place.latitude) === region);
  const countries = new Set(inRegion.map((place) => place.country));
  const pins = inRegion.map(({ key, name, latitude, longitude, href, figure }) => {
    const [x, y] = project(frame, longitude, latitude);
    return { key, name, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, href, figure, buckets: bucketsOf(figure) };
  });
  const references = WORLD_CITIES.flatMap((city) => {
    if (regionOf(city.longitude, city.latitude) !== region || pins.some((pin) => pin.name === city.name)) return [];
    const [x, y] = project(frame, city.longitude, city.latitude);
    return pins.some((pin) => Math.hypot(pin.x - x, pin.y - y) < NEAR) ? [] : [{ name: city.name, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }];
  });
  // 國名壓在釘子或它的字上時不寫 標題已經寫了在哪一國 釘子的字寫在右邊
  const labels = shapes.labels.filter(({ name, x, y, room }) => {
    const size = labelSize(room);
    const half = (name.length * size * 1.35) / 2;
    return pins.every((pin) => x + half < pin.x - 12 || x - half > pin.x + 52 || y < pin.y - 30 || y - size > pin.y + 6);
  });
  return {
    kind: "region",
    region,
    viewBox: `0 0 ${Math.round(shapes.width)} ${Math.round(shapes.height)}`,
    countries: shapes.countries.map(({ code, d }) => ({ d, mine: code !== null && countries.has(code) })),
    labels: labels.map(({ name, x, y, room }) => ({ name, x, y, size: labelSize(room) })),
    pins,
    references,
  };
}
