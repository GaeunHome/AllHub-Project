import Image from "next/image";
import { COUNTRY_NAMES } from "../../lib/cities";
import type { WeatherArt } from "../weather-view";
import type { AdviceArt } from "../detail-view";

// 圖都是 public/images 的靜態檔 來源與授權寫在各自資料夾的 LICENSE.md

export function WeatherImage({ art, alt, size }: { art: WeatherArt; alt: string; size: number }) {
  return <Image src={`/images/weather/${art}.png`} alt={alt} width={size} height={size} unoptimized className="shrink-0" />;
}

/** 建議清單與特報每一列左邊的小圖 */
export type TileArt = AdviceArt | "warning";

/** 旁邊就是標題 對報讀器是裝飾 */
export function TileImage({ art }: { art: TileArt }) {
  return <Image src={`/images/weather/${art}.png`} alt="" width={28} height={28} unoptimized className="shrink-0" />;
}

/** 台灣的縣市沒有國家代碼 不畫 名稱旁邊已經看得出是哪裡 所以對報讀器是裝飾 */
export function Flag({ country, size }: { country: string | null; size: number }) {
  // 只留內建城市的國旗 以前用英文搜尋加的其他國家不畫 才不會破圖
  if (!country || !Object.hasOwn(COUNTRY_NAMES, country)) return null;
  return <Image src={`/images/flags/${country}.svg`} alt="" width={size} height={size} unoptimized className="shrink-0" />;
}
