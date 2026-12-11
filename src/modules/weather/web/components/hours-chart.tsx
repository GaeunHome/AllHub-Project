import type { ChartPoint } from "../detail-view";

// 接下來 36 小時 溫度是折線 降雨機率是下面的長條 圖是 SVG 寬度跟著容器縮放

const WIDTH = 640;
const SIDE = 18;
const TOP = 44;
const BASE = 170;
const BAR_HEIGHT = 48;

export function HoursChart({ points }: { points: ChartPoint[] }) {
  if (points.length < 2) return null;
  const step = (WIDTH - SIDE * 2) / (points.length - 1);
  const temperatures = points.flatMap((point) => (point.temperature === null ? [] : [point.temperature]));
  const min = Math.min(...temperatures);
  // 溫差小時線不會畫得上下亂跳
  const span = Math.max(Math.max(...temperatures) - min, 4);
  const xOf = (index: number) => SIDE + index * step;
  const yOf = (temperature: number) => TOP + 18 + (BASE - TOP - 56) * (1 - (temperature - min) / span);
  const line = points.flatMap((point, index) => (point.temperature === null ? [] : [`${xOf(index)},${yOf(point.temperature)}`]));
  // 跨到明天的那一格前面畫一條虛線
  const tomorrow = points.findIndex((point) => point.time.slice(0, 10) !== points[0].time.slice(0, 10));
  const divider = tomorrow > 0 ? xOf(tomorrow - 0.5) : null;

  return (
    <figure className="wx-chart">
      <figcaption className="font-semibold">接下來 36 小時</figcaption>
      <div className="wx-chart-scroll">
        <svg viewBox={`0 0 ${WIDTH} 196`} aria-hidden className="wx-chart-svg">
          {points.map((point, index) =>
            point.rain === null ? null : (
              <g key={`rain-${point.time}`} className="wx-chart-rain">
                <rect x={xOf(index) - 9} y={BASE - (point.rain / 100) * BAR_HEIGHT} width={18} height={(point.rain / 100) * BAR_HEIGHT} rx={3} />
                <text x={xOf(index)} y={BASE - (point.rain / 100) * BAR_HEIGHT - 4} textAnchor="middle">
                  {point.rain}%
                </text>
              </g>
            ),
          )}
          {divider !== null && (
            <g className="wx-chart-divider">
              <line x1={divider} x2={divider} y1={TOP - 8} y2={BASE} />
              <text x={divider + 5} y={TOP - 10}>
                明天
              </text>
            </g>
          )}
          {line.length > 1 && <polyline points={line.join(" ")} className="wx-chart-line" />}
          {points.map((point, index) => (
            <g key={point.time}>
              <image href={`/images/weather/${point.art}.png`} x={xOf(index) - 11} y={2} width={22} height={22} />
              {point.temperature !== null && (
                <>
                  <circle cx={xOf(index)} cy={yOf(point.temperature)} r={3.5} className="wx-chart-dot" />
                  <text x={xOf(index)} y={yOf(point.temperature) - 10} textAnchor="middle" className="wx-chart-temp">
                    {point.temperature}°
                  </text>
                </>
              )}
              <text x={xOf(index)} y={BASE + 20} textAnchor="middle">
                {point.clock}
              </text>
            </g>
          ))}
        </svg>
      </div>
      {/* 圖對報讀器是裝飾 數字另外列一份 */}
      <ol className="sr-only">
        {points.map((point) => (
          <li key={point.time}>{[point.clock, point.temperature === null ? null : `${point.temperature}°`, point.rain === null ? null : `降雨機率 ${point.rain}%`].filter(Boolean).join(" ")}</li>
        ))}
      </ol>
    </figure>
  );
}
