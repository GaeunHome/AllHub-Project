import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { Station } from "../lib/aqi";
import { COUNTIES, type County } from "../lib/counties";
import type { Forecast } from "../lib/forecast";
import type { Warning } from "../lib/warnings";
import type { HourPoint, WeekDay, WorldPlace } from "../lib/weekly";
import type { WeatherPlace } from "../data/schema";
import { weatherTags } from "./cache-tags";
import { listPlaces } from "./places";
import { getSettings, type WeatherSettings } from "./settings";
import { fetchCountyHours, fetchCountyWeek, fetchForecasts, fetchStations, fetchWarnings, fetchWorldWeek, type WorldWeek } from "./weather";

// 只給頁面用 userId 是頁面從 session 拿到的登入者
// 預報照縣市共用 特報與空氣品質全台一份 都不分使用者 讀不到時短效期 幾分鐘後再試

/** 縣市與兩種通知的開關 還沒選過縣市是 null */
export async function cachedSettings(userId: string): Promise<WeatherSettings | null> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(weatherTags.settings);
  return getSettings(userId);
}

export async function cachedPlaces(userId: string): Promise<WeatherPlace[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(weatherTags.places);
  return listPlaces(userId);
}

export async function cachedCountyWeek(county: County): Promise<WeekDay[] | null> {
  "use cache: remote";
  cacheTag(weatherTags.external);
  const week = await fetchCountyWeek(county);
  if (week && week.length > 0) cacheLife("forecast");
  else cacheLife("external");
  return week;
}

export async function cachedCountyHours(county: County): Promise<HourPoint[] | null> {
  "use cache: remote";
  cacheTag(weatherTags.external);
  const hours = await fetchCountyHours(county);
  if (hours && hours.length > 0) cacheLife("forecast");
  else cacheLife("external");
  return hours;
}

/** 座標就是 key 同一個城市大家共用一份 才不會用掉 Open-Meteo 的額度 */
export async function cachedWorldWeek(latitude: number, longitude: number, timezone: WorldPlace["timezone"]): Promise<WorldWeek | null> {
  "use cache: remote";
  cacheTag(weatherTags.external);
  const week = await fetchWorldWeek({ latitude, longitude, timezone });
  if (week && week.days.length > 0) cacheLife("forecast");
  else cacheLife("external");
  return week;
}

/**
 * 全台的預報一次讀 天氣頁的地圖要 22 個縣市 首頁卡片也從這裡挑 每個縣市各問一次次數多很多
 * 氣象署一天更新好幾次 15 分鐘後背景重讀
 */
export async function cachedForecasts(): Promise<Partial<Record<County, Forecast>> | null> {
  "use cache: remote";
  cacheTag(weatherTags.external);
  const forecasts = await fetchForecasts(COUNTIES);
  if (forecasts) cacheLife("forecast");
  else cacheLife("external");
  return forecasts && Object.fromEntries(forecasts);
}

/** 回應裡沒有的縣市是 null 跟讀不到一樣 */
export async function cachedForecast(county: County): Promise<Forecast | null> {
  const forecasts = await cachedForecasts();
  return forecasts?.[county] ?? null;
}

/** 特報全台一份 跟排程同一個請求 每個縣市各問一次的話次數多很多 沒有特報是空陣列 讀不到是 null */
export async function cachedTaiwanWarnings(): Promise<Partial<Record<County, Warning[]>> | null> {
  "use cache: remote";
  cacheTag(weatherTags.external);
  const warnings = await fetchWarnings();
  if (warnings) cacheLife("warnings");
  else cacheLife("external");
  return warnings && Object.fromEntries(warnings);
}

/** 回應裡沒有的縣市當成沒有特報 */
export async function cachedWarnings(county: County): Promise<Warning[] | null> {
  const warnings = await cachedTaiwanWarnings();
  return warnings && (warnings[county] ?? []);
}

/** 空氣品質每小時更新 全台一份 */
export async function cachedStations(): Promise<Station[] | null> {
  "use cache: remote";
  cacheTag(weatherTags.external);
  const stations = await fetchStations();
  if (stations) cacheLife("air");
  else cacheLife("external");
  return stations;
}
