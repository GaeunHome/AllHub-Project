import { weekdayNameOfKey } from "@/core/time";
import type { HourPoint, WeekDay } from "../lib/weekly";
import { weatherArt, type WeatherArt } from "./weather-view";

// 天氣頁要畫的一週與每小時

export type WeekRow = WeekDay & { label: string; art: WeatherArt; left: number; right: number };

const weekday = (date: string) => `星期${weekdayNameOfKey(date)}`;

/** 溫度條的位置是這一週最低到最高的比例 看得出哪天比較冷 */
export function weekRows(week: readonly WeekDay[]): WeekRow[] {
  const lows = week.flatMap(({ low }) => (low === null ? [] : [low]));
  const highs = week.flatMap(({ high }) => (high === null ? [] : [high]));
  const min = Math.min(...lows, ...highs);
  const max = Math.max(...lows, ...highs);
  const span = Math.max(max - min, 1);
  return week.map((day, index) => ({
    ...day,
    label: index === 0 ? "今天" : weekday(day.date),
    art: weatherArt(day.weather ?? "", false),
    left: day.low === null ? 0 : ((day.low - min) / span) * 100,
    right: day.high === null ? 0 : ((max - day.high) / span) * 100,
  }));
}

export type HourColumn = HourPoint & { clock: string; art: WeatherArt };

/** time 已經是當地時間 所以幾點直接從字串拿 不換時區 */
export function hourColumn(hour: HourPoint): HourColumn {
  const clock = hour.time.slice(11, 16);
  const night = clock < "06:00" || clock >= "18:00";
  return { ...hour, clock, art: weatherArt(hour.weather ?? "", night) };
}

export function hourColumns(hours: readonly HourPoint[]): Record<string, HourColumn[]> {
  const columns: Record<string, HourColumn[]> = {};
  for (const hour of hours) (columns[hour.time.slice(0, 10)] ??= []).push(hourColumn(hour));
  return columns;
}
