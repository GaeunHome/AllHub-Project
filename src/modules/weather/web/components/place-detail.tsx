import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Icon } from "@/core/ui/icon";
import { Skeleton } from "@/core/ui/skeleton";
import type { County } from "../../lib/counties";
import type { Forecast } from "../../lib/forecast";
import { upcomingHours } from "../../lib/weekly";
import { adviceRows, chartPoints, nowView, summaryText, type NowView } from "../detail-view";
import { hoursOf, type PlaceWeek } from "../place-week";
import type { AirView, WarningRow } from "../weather-view";
import { hourColumns, weekRows } from "../weekly-view";
import { HoursChart } from "./hours-chart";
import { TileImage, WeatherImage } from "./weather-images";
import { WeekList } from "./week-list";

// 天氣頁右邊 選到的地方 使用者要的 字級只有三種 一列一件

type DetailProps = {
  name: string;
  /** 台灣寫現在是哪一段 國外寫國名與當地時間 */
  subtitle: string | null;
  /** 看的不是首頁的縣市時 回到它 */
  home: { name: string; href: string } | null;
  county: County | null;
  forecast: Forecast | null;
  week: PlaceWeek | null;
  air: AirView | null | undefined;
  /** 讀不到是 null 國外是空的 */
  warnings: WarningRow[] | null;
  now: Date;
};

function NowBlock({ view }: { view: NowView }) {
  const line = [view.feels === null ? null : `體感 ${view.feels}°`, view.range && `今天 ${view.range}`].filter(Boolean).join("，");
  return (
    <div className="wx-now">
      <WeatherImage art={view.art} alt="" size={64} />
      <p className="wx-now-temp">{view.temperature === null ? "--" : `${view.temperature}°`}</p>
      <div className="min-w-0">
        <p className="wx-now-weather">{view.weather ?? "預報暫時無法讀取"}</p>
        {line && <p className="text-ink-soft">{line}</p>}
      </div>
    </div>
  );
}

/** 台灣的每小時另外讀 讀到之前用預報這一段的溫度 */
export async function NowWithHours({ county, week, forecast, now }: { county: County | null; week: PlaceWeek; forecast: Forecast | null; now: Date }) {
  const hours = await hoursOf(county, week);
  return <NowBlock view={nowView({ hours, forecast, today: week.days[0], now, utcOffsetSeconds: week.utcOffsetSeconds })} />;
}

/** 台灣的每小時跟接下來 36 小時共用同一次讀取 */
export async function WeekWithHours({ county, week, now }: { county: County | null; week: PlaceWeek; now: Date }) {
  const hours = await hoursOf(county, week);
  return <WeekList rows={weekRows(week.days)} hours={hourColumns(upcomingHours(hours, now, week.utcOffsetSeconds))} />;
}

export async function ChartWithHours({ county, week, now }: { county: County | null; week: PlaceWeek; now: Date }) {
  const hours = await hoursOf(county, week);
  return <HoursChart points={chartPoints(hours, now, week.utcOffsetSeconds)} />;
}

function Alerts({ warnings }: { warnings: WarningRow[] | null }) {
  if (warnings === null) return <p className="wx-alert">天氣特報暫時無法讀取</p>;
  return warnings.map((row) => (
    <p key={row.label} className="wx-alert" data-severe={row.severe ? "" : undefined}>
      <TileImage art="warning" />
      <span>
        {row.label}
        {row.until && `，${row.until}`}
      </span>
    </p>
  ));
}

export function PlaceDetail({ name, subtitle, home, county, forecast, week, air, warnings, now }: DetailProps): ReactNode {
  const today = week?.days[0];
  const advice = adviceRows({ forecast, today, air, now });
  const summary = summaryText({ forecast, days: week?.days ?? [], now });
  const fallback = nowView({ hours: week?.hours ?? [], forecast, today, now, utcOffsetSeconds: week?.utcOffsetSeconds ?? 8 * 3600 });
  // 換城市時 key 跟著換 點了別的地方先顯示載入中 不用等每小時讀完
  const key = `${county ?? "world"}-${name}`;

  return (
    <section id="wx-detail" aria-labelledby="wx-place" className="wx-detail">
      <div className="wx-detail-head">
        <h2 id="wx-place" className="wx-detail-name">
          {name}
        </h2>
        {subtitle && <span className="text-ink-soft">{subtitle}</span>}
        {home && (
          <Link href={home.href} scroll={false} className="btn-secondary btn-sm wx-detail-home">
            <Icon name="house" className="size-4" />
            回到{home.name}
          </Link>
        )}
      </div>
      <Alerts warnings={warnings} />
      {week ? (
        <Suspense key={`now-${key}`} fallback={<NowBlock view={fallback} />}>
          <NowWithHours county={county} week={week} forecast={forecast} now={now} />
        </Suspense>
      ) : (
        <NowBlock view={fallback} />
      )}
      {summary && <p className="wx-summary">{summary}</p>}
      {advice.length > 0 && (
        <dl className="wx-advice">
          {advice.map((row) => (
            <div key={row.key} className="wx-advice-row">
              <TileImage art={row.art} />
              <dt className="font-semibold">{row.title}</dt>
              <dd>{row.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {week && week.days.length > 0 ? (
        <>
          {/* 一週先出現 每小時讀到了才能點開 氣象署慢或讀不到都不影響一週預報 */}
          <Suspense key={`week-${key}`} fallback={<WeekList rows={weekRows(week.days)} hours={{}} />}>
            <WeekWithHours county={county} week={week} now={now} />
          </Suspense>
          <Suspense key={`chart-${key}`} fallback={<Skeleton className="h-52 rounded-xl" />}>
            <ChartWithHours county={county} week={week} now={now} />
          </Suspense>
        </>
      ) : (
        <p className="text-ink">一週預報暫時無法讀取</p>
      )}
    </section>
  );
}
