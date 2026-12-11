
// 天氣頁的今天的細節 台灣與國外整理成同一種形狀 級數與等級照氣象署的表

/** level 與 gust 是蒲福風級 speed 是每秒公尺 氣象署的一週預報沒有陣風 */
type Wind = { direction: string | null; level: number | null; speed: number | null; gust: number | null };

/**
 * comfort 是氣象署的舒適度 國外沒有
 * sunrise sunset 是當地時間的 HH:mm 氣象署的一週預報沒有
 */
export type DayDetails = {
  feelsHigh: number | null;
  feelsLow: number | null;
  humidity: number | null;
  dewPoint: number | null;
  comfort: string | null;
  wind: Wind | null;
  uv: number | null;
  sunrise: string | null;
  sunset: string | null;
};

/** 氣象署蒲福風級表每一級的下限 單位是每秒公尺 */
const BEAUFORT_FLOORS = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7, 37, 41.5, 46.2, 51, 56.1];

export function beaufortLevel(speed: number): number {
  return BEAUFORT_FLOORS.filter((floor) => speed >= floor).length;
}

// 照氣象署的寫法 正東南西北前面加偏
const DIRECTIONS = ["偏北風", "東北風", "偏東風", "東南風", "偏南風", "西南風", "偏西風", "西北風"];

/** 角度是風吹來的方向 0 是北 順時針 */
export function windDirection(degrees: number): string {
  return DIRECTIONS[Math.round((((degrees % 360) + 360) % 360) / 45) % DIRECTIONS.length];
}

/** 方向與級數都讀不到時整格不畫 */
export const windOf = (direction: string | null, level: number | null, speed: number | null = null, gust: number | null = null): Wind | null =>
  direction === null && level === null ? null : { direction, level, speed, gust };

/** 一天兩段的舒適度 從比較冷的寫到比較熱的 */
export function comfortText(low: string | null, high: string | null): string | null {
  if (low === null || high === null || low === high) return low ?? high;
  return `${low}到${high}`;
}

/** 氣象署的紫外線分級 上限含在那一級裡 */
const UV_LEVELS = [
  { max: 2, label: "低量級" },
  { max: 5, label: "中量級" },
  { max: 7, label: "高量級" },
  { max: 10, label: "過量級" },
  { max: Infinity, label: "危險級" },
] as const;

export function uvLevel(index: number): (typeof UV_LEVELS)[number]["label"] {
  return (UV_LEVELS.find((level) => index <= level.max) ?? UV_LEVELS[UV_LEVELS.length - 1]).label;
}

// 照氣象署各級的防護建議縮短 高量級以上要避開中午
const UV_ADVICE: Record<ReturnType<typeof uvLevel>, string> = {
  低量級: "不太需要防曬",
  中量級: "戴帽子、擦防曬",
  高量級: "10 到 14 點少曬太陽",
  過量級: "10 到 14 點避免外出",
  危險級: "盡量待在室內",
};

export const uvAdvice = (index: number): string => UV_ADVICE[uvLevel(index)];
