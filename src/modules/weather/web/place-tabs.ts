import type { WeatherPlace } from "../data/schema";
import { normalizeCounty, type County } from "../lib/counties";

/** 首頁選的縣市排第一個 不是 weather_places 的列 不能在這裡刪 */
export const PLACE_HOME = "home";

export type PlaceTab = Pick<WeatherPlace, "kind" | "name" | "country" | "latitude" | "longitude" | "timezone"> & { key: string; id: number | null };

/**
 * 首頁的縣市排第一個 存著的城市跟它一樣時不再列一次 資料留著
 * 使用者回報過 先加了桃園再把首頁改成桃園 出現兩個桃園
 */
export function placeTabs(settings: { county: string } | null, places: readonly WeatherPlace[]): PlaceTab[] {
  const home: PlaceTab[] = settings ? [{ key: PLACE_HOME, id: null, kind: "county", name: settings.county, country: null, latitude: null, longitude: null, timezone: null }] : [];
  const others = places.filter((place) => !(settings && place.kind === "county" && place.name === settings.county));
  return [...home, ...others.map(({ id, kind, name, country, latitude, longitude, timezone }) => ({ key: String(id), id, kind, name, country, latitude, longitude, timezone }))];
}

/** 地圖上點的縣市還沒存過時臨時當一個 key 就是縣市名 */
const countyTab = (county: County): PlaceTab => ({ key: county, id: null, kind: "county", name: county, country: null, latitude: null, longitude: null, timezone: null });

/**
 * 網址上的城市只從自己的清單挑 別人的 id 或亂填都回第一個
 * 22 個縣市是固定的清單 地圖上點哪一個都能看 存過的就亮那一顆膠囊
 */
export function pickPlace(tabs: readonly PlaceTab[], requested: string | string[] | undefined): PlaceTab {
  const found = tabs.find((tab) => tab.key === requested);
  if (found) return found;
  const county = typeof requested === "string" ? normalizeCounty(requested) : null;
  if (county === null) return tabs[0];
  return tabs.find((tab) => tab.kind === "county" && tab.name === county) ?? countyTab(county);
}

export const placeHref = (key: string) => `/weather?place=${encodeURIComponent(key)}`;
