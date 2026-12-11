import Link from "next/link";
import { DRAG_SCROLL } from "@/core/ui/drag-scroll";
import { Icon } from "@/core/ui/icon";
import { placeHref, PLACE_HOME, type PlaceTab } from "../place-tabs";
import type { WeatherArt } from "../weather-view";
import { ManagePlacesButton } from "./manage-places";
import { PendingPlace } from "./pending-place";
import { Flag, WeatherImage } from "./weather-images";

/** temperature 是現在這一段或今天的溫度 讀不到是 null */
export type PlaceChip = PlaceTab & { art: WeatherArt | null; temperature: number | null };

/** 使用者要的 這裡只切換城市 排序 移除與新增都在管理視窗 */
export function PlaceChips({ chips, selectedKey }: { chips: PlaceChip[]; selectedKey: string }) {
  return (
    <div className="wx-places-row">
      <span className="font-semibold">我的城市</span>
      <nav aria-label="我的城市" {...DRAG_SCROLL} className="wx-places no-scrollbar">
        {chips.map((chip) => (
          <Link key={chip.key} href={placeHref(chip.key)} scroll={false} aria-current={chip.key === selectedKey ? "page" : undefined} className="wx-chip">
            {chip.key === PLACE_HOME && <Icon name="house" className="size-4" label="首頁的縣市" />}
            <Flag country={chip.country} size={18} />
            {chip.art && <WeatherImage art={chip.art} alt="" size={20} />}
            {chip.name}
            {chip.temperature !== null && <b className="tabular-nums">{chip.temperature}°</b>}
            <PendingPlace />
          </Link>
        ))}
      </nav>
      {/* 城市再多管理都看得到 放在會橫向捲動的那一排外面 */}
      <ManagePlacesButton tabs={chips} />
    </div>
  );
}
