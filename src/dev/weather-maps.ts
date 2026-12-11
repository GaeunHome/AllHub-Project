// 天氣頁地圖的形狀 從 TopoJSON 算成 SVG 路徑寫進 src/modules/weather/lib/maps
// 用法與來源見 src/modules/weather/lib/maps/LICENSE.md

import { readFileSync, writeFileSync } from "node:fs";
import { MAP_REGIONS, TAIWAN_FRAME, TAIWAN_INSETS, mapSize, project, projectInset, type MapFrame, type MapInset, type MapRegionId } from "../modules/weather/lib/map.ts";

type Point = [number, number];
type Ring = Point[];
type Polygon = Ring[];
type Topology = {
  transform: { scale: Point; translate: Point };
  arcs: Point[][];
  objects: Record<string, { geometries: { type: string; id?: string; arcs?: unknown; properties?: Record<string, string> }[] }>;
};

const OUT = new URL("../modules/weather/lib/maps/", import.meta.url);
// 產生的檔案從這裡拿型別 寫成變數 架構檢查才不會把字串裡的 import 當成這個檔案的
const TYPES_FROM = JSON.stringify("../map");

/** 國名只標這些 國碼對到 WORLD_CITIES 的 country 才能把城市所在的國家畫深一點 */
const COUNTRIES: Record<string, { code: string; name: string }> = {
  "392": { code: "jp", name: "日本" },
  "410": { code: "kr", name: "韓國" },
  "408": { code: "kp", name: "北韓" },
  "156": { code: "cn", name: "中國" },
  "643": { code: "ru", name: "俄羅斯" },
  "158": { code: "tw", name: "臺灣" },
  "344": { code: "hk", name: "香港" },
  "446": { code: "mo", name: "澳門" },
  "764": { code: "th", name: "泰國" },
  "104": { code: "mm", name: "緬甸" },
  "418": { code: "la", name: "寮國" },
  "116": { code: "kh", name: "柬埔寨" },
  "704": { code: "vn", name: "越南" },
  "458": { code: "my", name: "馬來西亞" },
  "702": { code: "sg", name: "新加坡" },
  "360": { code: "id", name: "印尼" },
  "608": { code: "ph", name: "菲律賓" },
  "036": { code: "au", name: "澳洲" },
  "826": { code: "gb", name: "英國" },
  "372": { code: "ie", name: "愛爾蘭" },
  "250": { code: "fr", name: "法國" },
  "276": { code: "de", name: "德國" },
  "724": { code: "es", name: "西班牙" },
  "380": { code: "it", name: "義大利" },
  "756": { code: "ch", name: "瑞士" },
  "056": { code: "be", name: "比利時" },
  "528": { code: "nl", name: "荷蘭" },
  "840": { code: "us", name: "美國" },
  "124": { code: "ca", name: "加拿大" },
  "484": { code: "mx", name: "墨西哥" },
};

const round = (value: number) => Math.round(value * 10) / 10;

function decodeArcs(topology: Topology): Point[][] {
  const [sx, sy] = topology.transform.scale;
  const [tx, ty] = topology.transform.translate;
  return topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]): Point => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty];
    });
  });
}

function simplifyOpen(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const length = Math.hypot(bx - ax, by - ay) || 1e-9;
    let best = -1;
    let index = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const distance = Math.abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / length;
      if (distance > best) [best, index] = [distance, i];
    }
    if (best > tolerance) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** 自己繞一圈的邊 從離起點最遠的地方切成兩半 不然簡化後只剩起點 */
function simplify(points: Point[], tolerance: number): Point[] {
  const [first, last] = [points[0], points[points.length - 1]];
  if (points.length > 3 && first[0] === last[0] && first[1] === last[1]) {
    let far = 1;
    let best = -1;
    points.forEach(([x, y], i) => {
      const distance = Math.hypot(x - first[0], y - first[1]);
      if (distance > best) [best, far] = [distance, i];
    });
    return [...simplifyOpen(points.slice(0, far + 1), tolerance), ...simplifyOpen(points.slice(far), tolerance).slice(1)];
  }
  return simplifyOpen(points, tolerance);
}

/** 共用的邊只投影與簡化一次 相鄰的縣市之間才不會有縫 */
function shapes(topology: Topology, object: string, tolerance: number, projectorOf: (id: string) => (point: Point) => Point, keyOf: (geometry: Topology["objects"][string]["geometries"][number]) => string) {
  const raw = decodeArcs(topology);
  const done = new Map<number, Point[]>();
  const arcOf = (index: number, projector: (point: Point) => Point) => {
    const at = index >= 0 ? index : ~index;
    if (!done.has(at)) done.set(at, simplify(raw[at].map(projector), tolerance));
    const arc = done.get(at)!;
    return index >= 0 ? arc : [...arc].reverse();
  };
  return topology.objects[object].geometries.map((geometry) => {
    const key = keyOf(geometry);
    const projector = projectorOf(key);
    const polygons = (geometry.type === "Polygon" ? [geometry.arcs] : geometry.type === "MultiPolygon" ? geometry.arcs : []) as number[][][];
    const rings = polygons.map((polygon) =>
      polygon.map((ring) => {
        const points: Point[] = [];
        for (const index of ring) {
          const arc = arcOf(index, projector);
          points.push(...(points.length > 0 ? arc.slice(1) : arc));
        }
        return points;
      }),
    );
    return { key, polygons: rings };
  });
}

/** 切在框外一點的地方 框外的線畫不到 路徑也短很多 */
function clipRing(ring: Ring, min: Point, max: Point): Ring {
  const edges: [(p: Point) => boolean, (a: Point, b: Point) => Point][] = [
    [(p) => p[0] >= min[0], (a, b) => [min[0], a[1] + ((b[1] - a[1]) * (min[0] - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= max[0], (a, b) => [max[0], a[1] + ((b[1] - a[1]) * (max[0] - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= min[1], (a, b) => [a[0] + ((b[0] - a[0]) * (min[1] - a[1])) / (b[1] - a[1]), min[1]]],
    [(p) => p[1] <= max[1], (a, b) => [a[0] + ((b[0] - a[0]) * (max[1] - a[1])) / (b[1] - a[1]), max[1]]],
  ];
  let out = ring;
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    input.forEach((point, i) => {
      const previous = input[(i + input.length - 1) % input.length];
      if (inside(point)) {
        if (!inside(previous)) out.push(cross(previous, point));
        out.push(point);
      } else if (inside(previous)) out.push(cross(previous, point));
    });
    if (out.length === 0) break;
  }
  return out;
}

const area = (ring: Ring) => {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(sum / 2);
};

function inside([x, y]: Point, rings: Ring[]): boolean {
  let hit = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  return hit;
}

function edgeDistance([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** 字放在離邊界最遠的地方 凹的縣市重心可能落在外面 bounds 給了時只在框裡找 */
function labelPoint(polygons: Polygon[], bounds?: { width: number; height: number }): { at: Point; room: number } | null {
  const rings = polygons.flat();
  const xs = rings.flat().map((p) => p[0]);
  const ys = rings.flat().map((p) => p[1]);
  const [x0, x1] = bounds ? [12, bounds.width - 12] : [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = bounds ? [12, bounds.height - 12] : [Math.min(...ys), Math.max(...ys)];
  const step = Math.max((x1 - x0) / 70, (y1 - y0) / 70, 0.3);
  let best: Point | null = null;
  let room = -1;
  for (let x = x0; x <= x1; x += step)
    for (let y = y0; y <= y1; y += step) {
      if (!polygons.some((polygon) => inside([x, y], polygon))) continue;
      let distance = bounds ? Math.min(x, y, bounds.width - x, bounds.height - y) : Infinity;
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length && distance > room; j = i++) distance = Math.min(distance, edgeDistance([x, y], ring[j], ring[i]));
      if (distance > room) [room, best] = [distance, [round(x), round(y)]];
    }
  return best && { at: best, room: round(room) };
}

const pathOf = (polygons: Polygon[]) =>
  polygons
    .flat()
    .filter((ring) => ring.length > 2)
    .map((ring) => `M${ring.map(([x, y]) => `${round(x)},${round(y)}`).join("L")}Z`)
    .join("");

function taiwan(topology: Topology): string {
  const insets = new Map<string, MapInset>(TAIWAN_INSETS.map((inset) => [inset.county, inset]));
  const projectorOf = (county: string) => {
    const inset = insets.get(county);
    return inset ? ([lon, lat]: Point) => projectInset(inset, lon, lat) : ([lon, lat]: Point) => project(TAIWAN_FRAME, lon, lat);
  };
  const counties = shapes(topology, "counties", 0.35, projectorOf, (geometry) => (geometry.properties?.COUNTYNAME ?? "").replaceAll("台", "臺")).map(({ key, polygons }) => {
    // 小島太小的拿掉 離島縣整個留著
    const kept = insets.has(key) || key === "澎湖縣" ? polygons : polygons.filter((polygon) => area(polygon[0]) > 0.4);
    const biggest = [...kept].sort((a, b) => area(b[0]) - area(a[0]))[0];
    return { county: key, d: pathOf(kept), label: labelPoint([biggest])!.at };
  });
  const { width, height } = mapSize(TAIWAN_FRAME);
  return `// 由 src/dev/weather-maps.ts 產生 不要手改 來源見同資料夾的 LICENSE.md
import type { TaiwanShapes } from ${TYPES_FROM};

export const TAIWAN_SHAPES: TaiwanShapes = ${JSON.stringify({ width: round(width), height: round(height), counties })};
`;
}

function region(topology: Topology, id: MapRegionId): object {
  const frame: MapFrame = MAP_REGIONS[id];
  const { width, height } = mapSize(frame);
  const pad = 12;
  const tolerance = id === "world" ? 0.5 : 0.6;
  const countries = shapes(topology, "countries", tolerance, () => ([lon, lat]: Point) => project(frame, lon, lat), (geometry) => geometry.id ?? "")
    .map(({ key, polygons }) => ({
      key,
      polygons: polygons.map((polygon) => polygon.map((ring) => clipRing(ring, [-pad, -pad], [width + pad, height + pad])).filter((ring) => ring.length > 2 && area(ring) > 0.3)).filter((polygon) => polygon.length > 0),
    }))
    .filter(({ polygons }) => polygons.length > 0);
  const labels =
    id === "world"
      ? []
      : countries.flatMap(({ key, polygons }) => {
          const known = COUNTRIES[key];
          const spot = known && labelPoint(polygons, { width, height });
          // 框裡只露出一小角的國家不寫名字
          return spot && spot.room >= 8 ? [{ name: known.name, x: spot.at[0], y: spot.at[1], room: spot.room }] : [];
        });
  return { width: round(width), height: round(height), countries: countries.map(({ key, polygons }) => ({ code: COUNTRIES[key]?.code ?? null, d: pathOf(polygons) })), labels };
}

function world(topology: Topology): string {
  const regions = Object.fromEntries((Object.keys(MAP_REGIONS) as MapRegionId[]).map((id) => [id, region(topology, id)]));
  return `// 由 src/dev/weather-maps.ts 產生 不要手改 來源見同資料夾的 LICENSE.md
import type { MapRegionId, RegionShapes } from ${TYPES_FROM};

export const REGION_SHAPES: Record<MapRegionId, RegionShapes> = ${JSON.stringify(regions)};
`;
}

if (import.meta.main) {
  const [taiwanFile, worldFile] = process.argv.slice(2);
  if (!taiwanFile || !worldFile) {
    console.error("用法：node src/dev/weather-maps.ts <counties-10t.json> <countries-10m.json>");
    process.exit(1);
  }
  writeFileSync(new URL("taiwan.ts", OUT), taiwan(JSON.parse(readFileSync(taiwanFile, "utf8"))));
  writeFileSync(new URL("world.ts", OUT), world(JSON.parse(readFileSync(worldFile, "utf8"))));
  console.log("已寫入 lib/maps/taiwan.ts 與 world.ts");
}
