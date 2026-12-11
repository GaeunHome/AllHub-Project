import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { EmptyState } from "@/core/ui/empty-state";
import { InfoTip } from "@/core/ui/info-tip";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { COUNTRY_NAMES } from "../../lib/cities";
import { COUNTIES, type County } from "../../lib/counties";
import { localClock, upcomingHours } from "../../lib/weekly";
import { cachedForecasts, cachedPlaces, cachedSettings, cachedStations, cachedTaiwanWarnings } from "../../service/cached";
import { weatherKeys } from "../../service/weather";
import { PlaceChips, type PlaceChip } from "../components/place-chips";
import { PlaceDetail } from "../components/place-detail";
import { AddPlaceButton } from "../components/place-form";
import { WeatherMap } from "../components/weather-map";
import { countyFigure, currentPeriod, periodHeading, regionMap, taiwanMap, type Figure, type MapMetric } from "../map-view";
import { pickPlace, placeHref, placeTabs, PLACE_HOME, type PlaceTab } from "../place-tabs";
import { weekOf, type PlaceWeek } from "../place-week";
import { airView, warningRows, weatherArt } from "../weather-view";

// web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來
export function WeatherPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <div data-accent={info.accent}>
      <Suspense fallback={<WeatherPageSkeleton />}>
        <WeatherPageBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** 國外城市在地圖與膠囊上的數字 有每小時就用現在這個小時的 */
function worldFigure(week: PlaceWeek | null, now: Date): Figure {
  const today = week?.days[0];
  const [hour] = week ? upcomingHours(week.hours ?? [], now, week.utcOffsetSeconds) : [];
  const clock = week ? localClock(now, week.utcOffsetSeconds) : "12:00";
  const weather = hour?.weather ?? today?.weather ?? null;
  return { temperature: hour?.temperature ?? today?.high ?? null, weather, art: weather === null ? null : weatherArt(weather, clock < "06:00" || clock >= "18:00"), rain: today?.rain ?? null, aqi: null, warning: null };
}

/** 使用者選的地圖版 一整塊 左邊全臺或國外的地圖 右邊選到的地方 */
export async function WeatherPageBody({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("weather");
  const [settings, places, params] = await Promise.all([cachedSettings(user.id), cachedPlaces(user.id), searchParams]);
  const tabs = placeTabs(settings, places);
  if (tabs.length === 0) return <EmptyState icon="cloud-sun" title="還沒有城市" hint="在首頁的天氣卡片選所在縣市，或新增想看的城市，台灣與國外都可以" action={<AddPlaceButton />} />;
  const selected = pickPlace(tabs, params.place);
  const keys = weatherKeys();
  const now = new Date();
  const worldTabs = tabs.filter((tab) => tab.kind === "world");
  // 預報 空氣品質與特報都是全台一份 大家共用 國外城市照座標共用
  const [forecasts, stations, warnings, week, worldWeeks] = await Promise.all([
    cachedForecasts(),
    keys.airQuality ? cachedStations() : undefined,
    keys.forecast ? cachedTaiwanWarnings() : null,
    weekOf(selected),
    Promise.all(worldTabs.map((tab) => weekOf(tab))),
  ]);
  const figures = Object.fromEntries(COUNTIES.map((county) => [county, countyFigure(county, forecasts?.[county], stations, warnings ? (warnings[county] ?? []) : null, now)])) as Record<County, Figure>;
  const worldFigures = new Map(worldTabs.map((tab, index) => [tab.key, worldFigure(worldWeeks[index], now)]));
  const figureOf = (tab: PlaceTab) => (tab.kind === "county" ? figures[tab.name as County] : worldFigures.get(tab.key));
  const chips: PlaceChip[] = tabs.map((tab) => ({ ...tab, art: figureOf(tab)?.art ?? null, temperature: figureOf(tab)?.temperature ?? null }));

  const homeTab = tabs.find((tab) => tab.key === PLACE_HOME) ?? null;
  const countyHref = (county: County) => placeHref(tabs.find((tab) => tab.kind === "county" && tab.name === county)?.key ?? county);
  const county = selected.kind === "county" ? (selected.name as County) : null;
  const metrics: MapMetric[] = county ? ["temperature", "rain", ...(stations !== undefined ? (["aqi"] as const) : []), ...(keys.forecast ? (["warning"] as const) : [])] : ["temperature", "rain"];
  const local = week && !county ? `當地 ${localClock(now, week.utcOffsetSeconds)}` : null;
  const country = selected.country ? (COUNTRY_NAMES[selected.country] ?? null) : null;

  const map = county
    ? taiwanMap(figures, homeTab ? (homeTab.name as County) : null, countyHref)
    : regionMap(
        { longitude: selected.longitude ?? 0, latitude: selected.latitude ?? 0 },
        worldTabs.map((tab) => ({ key: tab.key, name: tab.name, country: tab.country, latitude: tab.latitude ?? 0, longitude: tab.longitude ?? 0, href: placeHref(tab.key), figure: worldFigures.get(tab.key)! })),
      );

  return (
    <div className="wx-board">
      <WeatherMap view={map} metrics={metrics} title={county ? "全臺天氣" : (country ?? selected.name)} subtitle={county ? periodHeading(forecasts, now) : local} backHref={county ? null : placeHref(homeTab?.key ?? "臺北市")} selected={county ?? selected.key}>
        <div className="flex items-center gap-2">
          <PlaceChips chips={chips} selectedKey={selected.key} />
          <InfoTip label="天氣頁的資料來源">資料：中央氣象署、環境部、Open-Meteo（CC BY 4.0）</InfoTip>
        </div>
      </WeatherMap>
      <PlaceDetail
        name={selected.name}
        subtitle={county ? (currentPeriod(forecasts, now)?.label ?? null) : [country, local].filter(Boolean).join("，") || null}
        home={homeTab && selected.key !== PLACE_HOME && selected.name !== homeTab.name ? { name: homeTab.name, href: placeHref(PLACE_HOME) } : null}
        county={county}
        forecast={county ? (forecasts?.[county] ?? null) : null}
        week={week}
        air={county && stations !== undefined ? stations && airView(stations, county) : undefined}
        warnings={county ? (warnings === null ? (keys.forecast ? null : []) : warningRows(warnings[county] ?? [], now)) : []}
        now={now}
      />
    </div>
  );
}

function WeatherPageSkeleton() {
  return (
    <LoadingState label="載入天氣…" className="wx-board">
      <Skeleton className="h-[36rem] rounded-2xl" />
      <Skeleton className="h-[36rem] rounded-2xl" />
    </LoadingState>
  );
}
