import { uvAdvice, uvLevel } from "../lib/details";
import { isNight, periodLabel, upcomingPeriods, type Forecast } from "../lib/forecast";
import { rainLevel, rainOutlook, type RainLevel } from "../lib/rain";
import { localClock, upcomingHours, type HourPoint, type WeekDay } from "../lib/weekly";
import { weatherArt, type AirView, type WeatherArt } from "./weather-view";

// 天氣頁右邊的資訊 使用者要的 字級只有三種 建議一列一件 同樣大的字

/** 建議清單每一列左邊的 3D 小圖 檔名對 public/images/weather */
export type AdviceArt = "rain" | "sun" | "sun-rain" | "thermometer" | "sunglasses" | "leaf" | "mask" | "wind" | "droplet" | "sunrise";

export type Advice = { key: string; art: AdviceArt; title: string; text: string };

const RAIN_TEXT: Record<RainLevel, string> = { umbrella: "要帶", maybe: "帶把折傘", dry: "不用" };
const RAIN_ART: Record<RainLevel, AdviceArt> = { umbrella: "rain", maybe: "sun-rain", dry: "sun" };

/** 穿著照今天的最低溫 站長通過的樣稿寫法 10 度以下厚外套 16 度以下外套 21 度以下薄外套 */
export function clothing(low: number): string {
  if (low <= 10) return "厚外套";
  if (low <= 16) return "外套";
  if (low <= 21) return "薄外套";
  return "短袖就好";
}

const range = (low: number | null, high: number | null) => (low === null || high === null ? null : low === high ? `${low}°` : `${low}° 到 ${high}°`);

type AdviceInput = {
  /** 台灣的縣市才有 國外是 null */
  forecast: Forecast | null;
  today: WeekDay | undefined;
  /** 沒設環境部的授權碼或國外是 undefined 讀不到是 null */
  air: AirView | null | undefined;
  now: Date;
};

function rainAdvice({ forecast, today, now }: AdviceInput): Advice | null {
  // 台灣跟首頁卡片一樣看現在這一段與下一段
  const outlook = forecast ? rainOutlook(upcomingPeriods(forecast, now).slice(0, 2)) : null;
  if (outlook) {
    const { level, peak } = outlook;
    return { key: "rain", art: RAIN_ART[level], title: "帶傘", text: `${RAIN_TEXT[level]}，${periodLabel(new Date(peak.start), now)}降雨 ${peak.rain}%` };
  }
  if (today?.rain === null || today?.rain === undefined) return null;
  const level = rainLevel(today.rain);
  return { key: "rain", art: RAIN_ART[level], title: "帶傘", text: `${RAIN_TEXT[level]}，今天降雨 ${today.rain}%` };
}

/** 讀不到的那一列不畫 */
export function adviceRows(input: AdviceInput): Advice[] {
  const { today, air } = input;
  const details = today?.details;
  const rows: (Advice | null)[] = [
    rainAdvice(input),
    today && today.low !== null ? { key: "wear", art: "thermometer", title: "穿著", text: [clothing(today.low), range(today.low, today.high)].filter(Boolean).join("，今天 ") } : null,
    details && details.uv !== null ? { key: "uv", art: "sunglasses", title: "防曬", text: `${uvAdvice(details.uv)}，紫外線 ${details.uv} ${uvLevel(details.uv)}` } : null,
    air ? { key: "air", art: air.warn ? "mask" : "leaf", title: "空氣", text: `AQI ${air.aqi} ${air.level}${air.warn ? "，少在戶外久待" : ""}` } : null,
    details?.wind
      ? { key: "wind", art: "wind", title: "風", text: [[details.wind.direction, details.wind.level === null ? null : `${details.wind.level} 級`].filter(Boolean).join(" "), details.humidity === null ? null : `濕度 ${details.humidity}%`].filter(Boolean).join("，") }
      : details && details.humidity !== null
        ? { key: "humidity", art: "droplet", title: "濕度", text: `${details.humidity}%` }
        : null,
    details && details.sunrise !== null && details.sunset !== null
      ? { key: "sun", art: "sunrise", title: "日照", text: `${details.sunrise} 日出，${details.sunset} 日落` }
      : details && (details.comfort !== null || details.feelsLow !== null)
        ? { key: "feels", art: "thermometer", title: "體感", text: [range(details.feelsLow, details.feelsHigh), details.comfort].filter(Boolean).join("，") }
        : null,
  ];
  return rows.filter((row) => row !== null);
}

/** 台灣照預報的兩段寫 國外照今天與明天 讀不到時是 null */
export function summaryText({ forecast, days, now }: { forecast: Forecast | null; days: readonly WeekDay[]; now: Date }): string | null {
  const periods = forecast ? upcomingPeriods(forecast, now).slice(0, 2) : [];
  const parts =
    periods.length > 0
      ? periods.map((period) => `${periodLabel(new Date(period.start), now)}${period.description}${period.rain === null ? "" : `，降雨機率 ${period.rain}%`}`)
      : days.slice(0, 2).flatMap((day, index) => {
          const temperature = range(day.low, day.high);
          return day.weather === null && temperature === null ? [] : [[`${index === 0 ? "今天" : "明天"}${day.weather ?? ""}`, temperature].filter(Boolean).join("，")];
        });
  return parts.length > 0 ? `${parts.join("；")}。` : null;
}

/** 現在的大數字 有每小時就用這個小時的 沒有時用預報這一段的 */
export type NowView = { temperature: number | null; weather: string | null; art: WeatherArt; feels: number | null; range: string | null };

export function nowView({ hours, forecast, today, now, utcOffsetSeconds }: { hours: readonly HourPoint[]; forecast: Forecast | null; today: WeekDay | undefined; now: Date; utcOffsetSeconds: number }): NowView {
  const [hour] = upcomingHours(hours, now, utcOffsetSeconds);
  const [period] = forecast ? upcomingPeriods(forecast, now) : [];
  const clock = localClock(now, utcOffsetSeconds);
  const night = clock < "06:00" || clock >= "18:00";
  const weather = period?.description ?? hour?.weather ?? today?.weather ?? null;
  const periodTemperature = period ? ((isNight(new Date(period.start)) ? period.minTemp : period.maxTemp) ?? period.maxTemp ?? period.minTemp) : null;
  return {
    temperature: hour?.temperature ?? periodTemperature ?? today?.high ?? null,
    weather,
    art: weatherArt(weather ?? "", night),
    feels: hour?.feels ?? null,
    range: today ? range(today.low, today.high) : null,
  };
}

/** 接下來 36 小時的圖 每 3 小時一點 最多 13 點 */
export type ChartPoint = { time: string; clock: string; temperature: number | null; rain: number | null; art: WeatherArt };

const THREE_HOURS_MS = 3 * 3600 * 1000;
// 時間是當地的字串 當成 UTC 解析只拿來算差幾小時
const instantOf = (time: string) => Date.parse(`${time}:00Z`);

/** 國外每小時一點 氣象署可能三小時一點 都挑隔至少三小時的 */
export function chartPoints(hours: readonly HourPoint[], now: Date, utcOffsetSeconds: number): ChartPoint[] {
  let last = -Infinity;
  return upcomingHours(hours, now, utcOffsetSeconds)
    .filter(({ time }) => {
      if (instantOf(time) - last < THREE_HOURS_MS) return false;
      last = instantOf(time);
      return true;
    })
    .slice(0, 13)
    .map(({ time, temperature, rain, weather }) => {
      const clock = time.slice(11, 13);
      const night = clock < "06" || clock >= "18";
      return { time, clock: `${clock}時`, temperature, rain, art: weatherArt(weather ?? "", night) };
    });
}
