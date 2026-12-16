import "server-only";
import { weatherEnv } from "@/core/env";
import { externalProblem, readExternalJson } from "@/core/external-url";
import { logMissing } from "@/core/json";
import { parseStations, type Station } from "../lib/aqi";
import type { County } from "../lib/counties";
import { parseForecast, type Forecast } from "../lib/forecast";
import { parseWarnings, type Warning } from "../lib/warnings";
import { parseCwaHours, parseCwaWeek, parseOpenMeteoHours, parseOpenMeteoWeek, type HourPoint, type WeekDay, type WorldPlace } from "../lib/weekly";

// 授權碼只在伺服器用 不進快取的 key 也不進回傳值

const FORECAST_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-C0032-001";
const WARNING_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/W-C0033-001";
const AQI_URL = "https://data.moenv.gov.tw/api/v2/aqx_p_432";
const WEEK_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-091";
const HOURS_URL = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-089";
const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
const WEEK_DAYS = "7";
// 首頁在等 等不到就先顯示讀不到
const TIMEOUT_MS = 8_000;
// 排程沒有人在等 全台的回應也比較大 多等一點
export const ALL_COUNTIES_TIMEOUT_MS = 15_000;

/** 這兩份資料的參數是大寫開頭 跟其他的不一樣 */
async function readCountyJson(endpoint: string, what: string, county: County, fetchImpl?: typeof fetch): Promise<unknown> {
  const key = weatherEnv().CWA_API_KEY;
  if (!key) return null;
  const url = new URL(endpoint);
  url.searchParams.set("Authorization", key);
  url.searchParams.set("LocationName", county);
  url.searchParams.set("format", "JSON");
  return readJson(url, what, fetchImpl);
}

/** 台灣的一週預報 讀不到或沒有授權碼回 null */
export async function fetchCountyWeek(county: County, fetchImpl?: typeof fetch): Promise<WeekDay[] | null> {
  const json = await readCountyJson(WEEK_URL, "一週預報", county, fetchImpl);
  return json === null ? null : parseCwaWeek(json, county);
}

/** 台灣的每小時 讀不到或沒有授權碼回 null */
export async function fetchCountyHours(county: County, fetchImpl?: typeof fetch): Promise<HourPoint[] | null> {
  const json = await readCountyJson(HOURS_URL, "每小時預報", county, fetchImpl);
  return json === null ? null : parseCwaHours(json, county);
}

export type WorldWeek = { days: WeekDay[]; hours: HourPoint[]; utcOffsetSeconds: number };

// 今天的細節跟一週預報同一個請求 不多用額度
const OPEN_METEO_DAILY =
  "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,apparent_temperature_max,apparent_temperature_min,wind_speed_10m_max,wind_direction_10m_dominant,wind_gusts_10m_max,uv_index_max,sunrise,sunset";
const OPEN_METEO_HOURLY = "temperature_2m,precipitation_probability,weather_code,relative_humidity_2m,dew_point_2m,apparent_temperature,uv_index";

/** 國外的一週預報 Open-Meteo 不用金鑰 額度照 IP 算 伺服器與別的網站共用 要放快取 */
export async function fetchWorldWeek({ latitude, longitude, timezone }: Pick<WorldPlace, "latitude" | "longitude" | "timezone">, fetchImpl?: typeof fetch): Promise<WorldWeek | null> {
  const url = new URL(OPEN_METEO_URL);
  // 風速用每秒公尺 才對得上氣象署的風級表
  url.search = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), daily: OPEN_METEO_DAILY, hourly: OPEN_METEO_HOURLY, wind_speed_unit: "ms", timezone, forecast_days: WEEK_DAYS }).toString();
  const json = await readJson(url, "國外的預報", fetchImpl);
  return json === null ? null : { days: parseOpenMeteoWeek(json), ...parseOpenMeteoHours(json) };
}

/** 有沒有設定授權碼 沒有時卡片說明要去哪裡申請 */
export function weatherKeys(): { forecast: boolean; airQuality: boolean } {
  const env = weatherEnv();
  return { forecast: Boolean(env.CWA_API_KEY), airQuality: Boolean(env.MOENV_API_KEY) };
}

/** 讀不到時 log 只記錯誤種類與狀態碼 網址帶著授權碼不能記 */
function readJson(url: URL, what: string, fetchImpl?: typeof fetch, timeoutMs = TIMEOUT_MS, onError?: (error: unknown) => void): Promise<unknown> {
  return readExternalJson(url.toString(), { module: "weather", what: `讀不到${what}`, fetchImpl, timeoutMs, onError });
}

/** 讀不到時 problem 是給系統狀態看的原因 */
export type WeatherRead<T> = { data: T; problem: null } | { data: null; problem: string };

const unread = (problem: string): { data: null; problem: string } => ({ data: null, problem });

/** county 是 null 時不帶 locationName 氣象署回全部的縣市 */
async function readCwaJson(endpoint: string, what: string, county: County | null, fetchImpl: typeof fetch | undefined, timeoutMs?: number): Promise<WeatherRead<unknown>> {
  const key = weatherEnv().CWA_API_KEY;
  if (!key) return unread("沒有設定氣象署的授權碼");
  const url = new URL(endpoint);
  url.searchParams.set("Authorization", key);
  if (county !== null) url.searchParams.set("locationName", county);
  url.searchParams.set("format", "JSON");
  let failure: unknown;
  const json = await readJson(url, what, fetchImpl, timeoutMs, (error) => (failure = error));
  return json === null ? unread(externalProblem(failure)) : { data: json, problem: null };
}

/**
 * 全台一次讀 再挑出要的縣市 回應裡沒有的縣市不放進結果
 * 一個縣市都解析不出來也算讀不到
 */
export async function readForecasts(counties: readonly County[], fetchImpl?: typeof fetch): Promise<WeatherRead<Map<County, Forecast>>> {
  const read = await readCwaJson(FORECAST_URL, "天氣預報", null, fetchImpl, ALL_COUNTIES_TIMEOUT_MS);
  if (read.problem !== null) return unread(read.problem);
  const forecasts = new Map<County, Forecast>();
  const missing = new Set<string>();
  for (const county of counties) {
    const parsed = parseForecast(read.data, county);
    for (const name of parsed.missing) missing.add(name);
    if (parsed.forecast) forecasts.set(county, parsed.forecast);
  }
  // 只記欄位名稱 不記縣市 看不出誰住哪裡
  logMissing("weather", "天氣預報", missing);
  return forecasts.size > 0 ? { data: forecasts, problem: null } : unread("回應裡讀不到任何縣市");
}

/** 讀不到 沒有授權碼或一個縣市都解析不出來回 null */
export async function fetchForecasts(counties: readonly County[], fetchImpl?: typeof fetch): Promise<Map<County, Forecast> | null> {
  return (await readForecasts(counties, fetchImpl)).data;
}

/**
 * 一律全台一次讀 頁面與排程同一個請求 沒有特報的是空陣列
 * 少了欄位只記名稱 不記縣市 看不出誰住哪裡
 */
export async function readWarnings(fetchImpl?: typeof fetch, timeoutMs?: number): Promise<WeatherRead<Map<County, Warning[]>>> {
  const read = await readCwaJson(WARNING_URL, "天氣警特報", null, fetchImpl, timeoutMs);
  if (read.problem !== null) return unread(read.problem);
  const { warnings, missing } = parseWarnings(read.data);
  logMissing("weather", "天氣警特報", missing);
  return warnings ? { data: warnings, problem: null } : unread("回應格式不對");
}

export async function fetchWarnings(fetchImpl?: typeof fetch, timeoutMs?: number): Promise<Map<County, Warning[]> | null> {
  return (await readWarnings(fetchImpl, timeoutMs)).data;
}

/** 全台的測站一次讀完 各縣市共用同一份 */
export async function fetchStations(fetchImpl?: typeof fetch): Promise<Station[] | null> {
  const key = weatherEnv().MOENV_API_KEY;
  if (!key) return null;
  const url = new URL(AQI_URL);
  url.searchParams.set("api_key", key);
  url.searchParams.set("limit", "1000");
  url.searchParams.set("format", "json");
  const json = await readJson(url, "空氣品質", fetchImpl);
  if (json === null) return null;
  const { stations, missing } = parseStations(json);
  logMissing("weather", "空氣品質", missing);
  return stations.length > 0 ? stations : null;
}
