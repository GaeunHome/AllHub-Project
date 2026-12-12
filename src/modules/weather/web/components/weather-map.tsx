"use client";

import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { SegmentedControl } from "@/core/ui/segmented-control";
import type { Buckets, Figure, MapCounty, MapMetric, MapPin, RegionMapView, TaiwanMapView } from "../map-view";
import { PendingMark } from "./pending-place";
import { WeatherImage } from "./weather-images";

// 地圖在瀏覽器上換指標與浮起來 數字與形狀都是伺服器算好的

const METRIC_LABELS: Record<MapMetric, string> = { temperature: "溫度", rain: "降雨", aqi: "空品", warning: "特報" };

const BUCKET_VARS: Record<MapMetric, string> = { temperature: "--wx-temp", rain: "--wx-rain", aqi: "--wx-aqi", warning: "--wx-warn" };

const fillOf = (buckets: Buckets, metric: MapMetric) => {
  const bucket = buckets[metric];
  return bucket === null ? "var(--wx-land)" : `var(${BUCKET_VARS[metric]}-${bucket})`;
};

/** 淺色時這幾級的底比較深 字換成白的 */
const darkFill = (buckets: Buckets, metric: MapMetric) => {
  const bucket = buckets[metric];
  return bucket !== null && ((metric === "rain" && bucket >= 3) || (metric === "aqi" && bucket >= 4) || (metric === "warning" && bucket === 2));
};

function valueText(figure: Figure, metric: MapMetric): string {
  if (metric === "temperature") return figure.temperature === null ? "" : `${figure.temperature}°`;
  if (metric === "rain") return figure.rain === null ? "" : `${figure.rain}%`;
  if (metric === "aqi") return figure.aqi === null ? "" : String(figure.aqi);
  return figure.warning === "severe" ? "警報" : figure.warning === "normal" ? "特報" : "";
}

/** 換選的地方時 原本的那一塊沉回去 新的慢慢浮起來 上一頁回來時也一樣 */
function useLift(selected: string) {
  const [lifted, setLifted] = useState(selected);
  const [sinking, setSinking] = useState<string | null>(null);
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) {
    setSeen(selected);
    if (selected !== lifted) {
      setSinking(lifted);
      setLifted(selected);
    }
  }
  const pick = (key: string) => {
    if (key === lifted) return;
    setSinking(lifted);
    setLifted(key);
  };
  return { lifted, sinking, pick, settle: () => setSinking(null) };
}

const HOUSE = "M-5 1 0-4 5 1V5H1.6V2.2H-1.6V5H-5Z";

function CountyLabel({ county, metric }: { county: MapCounty; metric: MapMetric }) {
  const [x, y] = county.callout ? [county.callout.x, county.callout.y] : county.label;
  const anchor = county.callout?.anchor ?? "middle";
  const value = valueText(county.figure, metric);
  // 拉到海上的字 線停在字的旁邊 不穿過字
  const end = county.callout && { x: anchor === "start" ? x - 5 : anchor === "end" ? x + 5 : x, y: anchor === "middle" ? y + 17 : y + 4 };
  const homeX = anchor === "start" ? x - 12 : anchor === "end" ? x - county.short.length * 11 - 8 : x - (county.short.length * 5.6 + 10);
  return (
    <g className="wx-label" data-sea={county.onSea ? "" : undefined} data-light={!county.onSea && darkFill(county.buckets, metric) ? "" : undefined}>
      {end && <path className="wx-lead" d={`M${county.label[0]},${county.label[1]}L${end.x},${end.y}`} />}
      {county.home && <path className="wx-home" d={HOUSE} transform={`translate(${homeX},${y - 6})`} />}
      <text x={x} y={y - 2} textAnchor={anchor} className="wx-label-name">
        {county.short}
      </text>
      {value && (
        <text x={x} y={y + 12} textAnchor={anchor} className="wx-label-value">
          {value}
        </text>
      )}
    </g>
  );
}

/** 選到的縣市複製一份放最上層 原本的位置變暗 像被拿起來 */
function LiftedCounty({ county, metric, state, onSettled }: { county: MapCounty; metric: MapMetric; state: "up" | "down"; onSettled?: () => void }) {
  const value = valueText(county.figure, metric);
  const width = county.short.length * 11.5 + value.length * 8.2 + 20;
  const [x, y] = county.label;
  return (
    <g className="wx-lift" data-state={state} style={{ "--wx-lift-scale": county.scale } as CSSProperties} onAnimationEnd={onSettled}>
      <path d={county.d} className="wx-lift-shape" style={{ fill: fillOf(county.buckets, metric) }} />
      {!county.callout && (
        <g className="wx-lift-chip">
          <rect x={x - width / 2} y={y - 11} width={width} height={22} rx={11} />
          <text x={x - width / 2 + 10} y={y + 4.5} className="wx-label-name">
            {county.short}
          </text>
          <text x={x + width / 2 - 10} y={y + 4.5} textAnchor="end" className="wx-label-value">
            {value}
          </text>
        </g>
      )}
    </g>
  );
}

function TaiwanSvg({ view, metric, lift }: { view: TaiwanMapView; metric: MapMetric; lift: ReturnType<typeof useLift> }) {
  const byName = new Map(view.counties.map((county) => [county.county, county]));
  const lifted = byName.get(lift.lifted as MapCounty["county"]);
  const sinking = lift.sinking ? byName.get(lift.sinking as MapCounty["county"]) : undefined;
  return (
    <svg viewBox={view.viewBox} className="wx-svg" role="group" aria-label={`全臺各縣市的${METRIC_LABELS[metric]}`}>
      {view.insets.map((inset) => (
        <Link key={inset.county} href={byName.get(inset.county)?.href ?? "#"} prefetch={false} scroll={false} tabIndex={-1} aria-hidden onClick={() => lift.pick(inset.county)}>
          <rect className="wx-inset" x={inset.x} y={inset.y} width={inset.width} height={inset.height} rx={8} />
        </Link>
      ))}
      {view.counties.map((county) => (
        <Link
          key={county.county}
          href={county.href}
          prefetch={false}
          scroll={false}
          aria-label={`${county.county} ${valueText(county.figure, metric)}`.trim()}
          aria-current={county.county === lift.lifted ? "page" : undefined}
          onClick={() => lift.pick(county.county)}
          className="wx-area"
        >
          <path d={county.d} className="wx-county" data-socket={county.county === lift.lifted ? "" : undefined} style={{ fill: fillOf(county.buckets, metric) }} />
          <PendingMark />
        </Link>
      ))}
      {view.counties.map((county) => (county.county === lift.lifted && !county.callout ? null : <CountyLabel key={county.county} county={county} metric={metric} />))}
      {sinking && sinking !== lifted && <LiftedCounty key={`down-${sinking.county}`} county={sinking} metric={metric} state="down" onSettled={lift.settle} />}
      {lifted && <LiftedCounty key={`up-${lifted.county}`} county={lifted} metric={metric} state="up" />}
    </svg>
  );
}

function PinMark({ pin, metric, up }: { pin: MapPin; metric: MapMetric; up: boolean }) {
  const { x, y } = pin;
  return (
    <g className="wx-pin" data-up={up ? "" : undefined}>
      <ellipse className="wx-pin-ground" cx={x} cy={y} rx={7} ry={2.6} />
      <text x={x + 16} y={y - 14} className="wx-pin-name">
        {pin.name}
      </text>
      <text x={x + 16} y={y + 1} className="wx-pin-value">
        {valueText(pin.figure, metric)}
      </text>
      <g className="wx-pin-body">
        <path className="wx-pin-drop" d={`M${x},${y}c-2-5-9-9-9-16a9,9 0 1,1 18,0c0,7-7,11-9,16z`} style={{ fill: fillOf(pin.buckets, metric) }} />
        <circle cx={x} cy={y - 16} r={3.2} className="wx-pin-dot" />
      </g>
    </g>
  );
}

function RegionSvg({ view, metric, lift, label }: { view: RegionMapView; metric: MapMetric; lift: ReturnType<typeof useLift>; label: string }) {
  // 選到的釘子最後畫 疊在其他釘子上面
  const pins = [...view.pins].sort((a, b) => Number(a.key === lift.lifted) - Number(b.key === lift.lifted));
  return (
    <svg viewBox={view.viewBox} className="wx-svg wx-svg-region" role="group" aria-label={label}>
      {view.countries.map((country, index) => (
        <path key={index} d={country.d} className="wx-country" data-mine={country.mine ? "" : undefined} />
      ))}
      {view.labels.map((item) => (
        <text key={item.name} x={item.x} y={item.y} className="wx-country-name" style={{ fontSize: item.size }}>
          {item.name}
        </text>
      ))}
      {view.references.map((city) => (
        <g key={city.name} className="wx-reference">
          <circle cx={city.x} cy={city.y} r={3} />
          <text x={city.x + 6} y={city.y + 4}>
            {city.name}
          </text>
        </g>
      ))}
      {pins.map((pin) => (
        <Link key={pin.key} href={pin.href} prefetch={false} scroll={false} aria-label={`${pin.name} ${valueText(pin.figure, metric)}`.trim()} aria-current={pin.key === lift.lifted ? "page" : undefined} onClick={() => lift.pick(pin.key)} className="wx-area">
          <PinMark pin={pin} metric={metric} up={pin.key === lift.lifted} />
          <PendingMark />
        </Link>
      ))}
    </svg>
  );
}

function Legend({ metric }: { metric: MapMetric }) {
  if (metric === "temperature" || metric === "rain") {
    return (
      <div className="wx-legend">
        <span>{metric === "temperature" ? "0°" : "0%"}</span>
        <span aria-hidden className="wx-legend-bar" data-metric={metric} />
        <span>{metric === "temperature" ? "34° 以上" : "80% 以上"}</span>
      </div>
    );
  }
  const items = metric === "aqi" ? ["良好", "普通", "對敏感族群不健康", "對所有族群不健康", "非常不健康", "危害"] : ["沒有", "特報", "警報"];
  return (
    <ul className="wx-legend">
      {items.map((item, index) => (
        <li key={item} className="wx-legend-swatch">
          <i aria-hidden style={{ background: `var(${BUCKET_VARS[metric]}-${index})` }} />
          {item}
        </li>
      ))}
    </ul>
  );
}

type SelectedSummary = { name: string; figure: Figure };

/** 手機上資訊在地圖下面 點了之後先在地圖下寫一行 再往下看 */
function SelectedBar({ selected, metric }: { selected: SelectedSummary | undefined; metric: MapMetric }) {
  if (!selected) return null;
  const { name, figure } = selected;
  return (
    <a href="#wx-detail" className="wx-selected">
      {figure.art && <WeatherImage art={figure.art} alt="" size={28} />}
      <span className="shrink-0 font-semibold whitespace-nowrap">{name}</span>
      <span className="shrink-0 font-semibold tabular-nums">{valueText(figure, metric === "aqi" || metric === "warning" ? "temperature" : metric)}</span>
      {figure.weather && <span className="min-w-0 truncate text-ink-soft">{figure.weather}</span>}
      <span className="wx-selected-go">
        看詳細
        <Icon name="chevron-down" className="size-4" />
      </span>
    </a>
  );
}

type WeatherMapProps = {
  view: TaiwanMapView | RegionMapView;
  /** 國外只有溫度與降雨 沒有環境部的授權碼時沒有空品 */
  metrics: MapMetric[];
  title: string;
  subtitle: string | null;
  /** 國外的地圖回到全臺 */
  backHref: string | null;
  /** 選到的縣市名或國外城市的 key */
  selected: string;
  children: ReactNode;
};

export function WeatherMap({ view, metrics, title, subtitle, backHref, selected, children }: WeatherMapProps) {
  const [picked, setPicked] = useState<MapMetric>(metrics[0]);
  const metric = metrics.includes(picked) ? picked : metrics[0];
  const lift = useLift(selected);
  const summary: SelectedSummary | undefined =
    view.kind === "taiwan"
      ? view.counties.flatMap((county) => (county.county === lift.lifted ? [{ name: county.county, figure: county.figure }] : []))[0]
      : view.pins.flatMap((pin) => (pin.key === lift.lifted ? [{ name: pin.name, figure: pin.figure }] : []))[0];

  return (
    <div className="wx-map">
      <div className="wx-map-head">
        {backHref && (
          <Link href={backHref} scroll={false} className="btn-secondary btn-sm">
            <Icon name="chevron-left" className="size-4" />
            全臺
          </Link>
        )}
        <h1 className="wx-map-title">{title}</h1>
        {subtitle && <span className="text-ink-soft">{subtitle}</span>}
        <InfoTip label="地圖的來源">臺灣縣市界線：內政部國土測繪中心，國界：Natural Earth</InfoTip>
        {metrics.length > 1 && (
          <div className="wx-metrics">
            <SegmentedControl label="地圖顯示" options={metrics.map((id) => ({ id, label: METRIC_LABELS[id] }))} value={metric} onChange={setPicked} variant="field" />
          </div>
        )}
      </div>
      <div className="wx-map-canvas">{view.kind === "taiwan" ? <TaiwanSvg view={view} metric={metric} lift={lift} /> : <RegionSvg view={view} metric={metric} lift={lift} label={`${title}附近我的城市的${METRIC_LABELS[metric]}`} />}</div>
      <SelectedBar selected={summary} metric={metric} />
      <Legend metric={metric} />
      {children}
    </div>
  );
}
