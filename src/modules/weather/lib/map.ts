import type { County } from "./counties";

// 天氣頁的地圖 經緯度照等距圓柱投影 經度乘上框中間緯度的 cos 才不會左右拉長
// 形狀由 src/dev/weather-maps.ts 先算好放在 lib/maps 這裡只放框與換算

/** scale 是一度緯度畫幾個單位 */
export type MapFrame = { west: number; east: number; south: number; north: number; scale: number };

/** 本島與澎湖照比例 金門連江太遠 照臺灣地圖的習慣放在左上角的小框 */
export const TAIWAN_FRAME: MapFrame = { west: 119.25, east: 122.08, south: 21.86, north: 25.42, scale: 175 };

/** from 是小框左上角的經緯度 to 是它在地圖上的位置 小島放大一點才點得到 */
export type MapInset = { county: County; scale: number; from: readonly [number, number]; to: readonly [number, number]; box: { x: number; y: number; width: number; height: number } };

export const TAIWAN_INSETS: readonly MapInset[] = [
  { county: "連江縣", scale: 1.25, from: [119.9, 26.4], to: [12, 14], box: { x: 4, y: 4, width: 112, height: 98 } },
  { county: "金門縣", scale: 1.25, from: [118.18, 24.53], to: [12, 128], box: { x: 4, y: 112, width: 112, height: 52 } },
];

/** 國外照城市所在的區域畫 內建清單的城市都落在其中一個 舊的自訂城市不在任何一個時用世界 */
export const MAP_REGIONS = {
  "east-asia": { west: 119.5, east: 146.6, south: 21.8, north: 45.8, scale: 24 },
  "hk-macau": { west: 113.2, east: 114.6, south: 21.9, north: 22.95, scale: 330 },
  "southeast-asia": { west: 94, east: 122, south: -10.5, north: 26.5, scale: 14 },
  australia: { west: 112, east: 155, south: -44.5, north: -9.5, scale: 11 },
  europe: { west: -11, east: 16, south: 41.5, north: 59.5, scale: 22 },
  usa: { west: -126, east: -65, south: 23.5, north: 50, scale: 8 },
  world: { west: -180, east: 180, south: -58, north: 84, scale: 1.4 },
} as const satisfies Record<string, MapFrame>;

export type MapRegionId = keyof typeof MAP_REGIONS;

const widthFactor = (frame: MapFrame) => Math.cos((((frame.north + frame.south) / 2) * Math.PI) / 180);

export function mapSize(frame: MapFrame): { width: number; height: number } {
  return { width: (frame.east - frame.west) * frame.scale * widthFactor(frame), height: (frame.north - frame.south) * frame.scale };
}

export function project(frame: MapFrame, longitude: number, latitude: number): [number, number] {
  return [(longitude - frame.west) * frame.scale * widthFactor(frame), (frame.north - latitude) * frame.scale];
}

/** 小框裡的點 照小框自己的放大倍數 */
export function projectInset(inset: MapInset, longitude: number, latitude: number): [number, number] {
  const scale = TAIWAN_FRAME.scale * inset.scale;
  return [inset.to[0] + (longitude - inset.from[0]) * scale * widthFactor(TAIWAN_FRAME), inset.to[1] + (inset.from[1] - latitude) * scale];
}

/** 離框的邊太近時釘子會被切掉 所以四周留一點 */
const EDGE = 0.05;

export function regionOf(longitude: number, latitude: number): MapRegionId {
  const inside = ([, frame]: [string, MapFrame]) => {
    const marginX = (frame.east - frame.west) * EDGE;
    const marginY = (frame.north - frame.south) * EDGE;
    return longitude > frame.west + marginX && longitude < frame.east - marginX && latitude > frame.south + marginY && latitude < frame.north - marginY;
  };
  const found = (Object.entries(MAP_REGIONS) as [MapRegionId, MapFrame][]).find((entry) => entry[0] !== "world" && inside(entry));
  return found ? found[0] : "world";
}

/** label 是放縣市名與數字的地方 離邊界最遠的那一點 */
export type CountyShape = { county: County; d: string; label: readonly [number, number] };

export type TaiwanShapes = { width: number; height: number; counties: readonly CountyShape[] };

/** code 是 WORLD_CITIES 用的兩碼國碼 不標名字的國家是 null room 是國名周圍有多少空間 字照它放大縮小 */
export type RegionShapes = {
  width: number;
  height: number;
  countries: readonly { code: string | null; d: string }[];
  labels: readonly { name: string; x: number; y: number; room: number }[];
};
