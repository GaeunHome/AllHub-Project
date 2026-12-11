import { describe, expect, it } from "vitest";
import { WORLD_CITIES } from "../cities";
import { COUNTIES } from "../counties";
import { MAP_REGIONS, TAIWAN_INSETS, mapSize, project, regionOf } from "../map";
import { TAIWAN_SHAPES } from "../maps/taiwan";
import { REGION_SHAPES } from "../maps/world";

describe("臺灣的地圖", () => {
  it("22 個縣市各一塊，名稱跟縣市清單一樣（台換成臺）", () => {
    expect(TAIWAN_SHAPES.counties.map((shape) => shape.county).sort()).toEqual([...COUNTIES].sort());
    expect(TAIWAN_SHAPES.counties.every((shape) => shape.d.startsWith("M"))).toBe(true);
  });

  it("金門、連江的字落在左上角自己的小框裡，其他縣市的字在本島的範圍裡", () => {
    for (const { county, label } of TAIWAN_SHAPES.counties) {
      const inset = TAIWAN_INSETS.find((it) => it.county === county);
      const [x, y] = label;
      if (inset) {
        expect([x >= inset.box.x && x <= inset.box.x + inset.box.width, y >= inset.box.y && y <= inset.box.y + inset.box.height]).toEqual([true, true]);
      } else {
        expect([x > 0 && x < TAIWAN_SHAPES.width, y > 0 && y < TAIWAN_SHAPES.height]).toEqual([true, true]);
      }
    }
  });
});

describe("國外的區域", () => {
  it("內建清單的每個城市都落在某個區域裡（不用世界圖），而且離框的邊有一段距離", () => {
    for (const city of WORLD_CITIES) {
      const id = regionOf(city.longitude, city.latitude);
      const frame = MAP_REGIONS[id];
      const { width, height } = mapSize(frame);
      const [x, y] = project(frame, city.longitude, city.latitude);
      expect({ city: city.name, world: id === "world" }).toEqual({ city: city.name, world: false });
      expect({ city: city.name, inside: x > width * 0.05 && x < width * 0.95 && y > height * 0.05 && y < height * 0.95 }).toEqual({ city: city.name, inside: true });
    }
  });

  it("城市所在的國家在那個區域裡有形狀，才畫得出深一點的國土", () => {
    for (const city of WORLD_CITIES) {
      const shapes = REGION_SHAPES[regionOf(city.longitude, city.latitude)];
      expect({ city: city.name, found: shapes.countries.some((country) => country.code === city.country) }).toEqual({ city: city.name, found: true });
    }
  });

  it("以前用英文搜尋加的城市不在任何區域裡時用世界圖（例如聖保羅）", () => {
    expect(regionOf(-46.63, -23.55)).toBe("world");
  });

  it("東亞那張寫日本、韓國的國名；世界圖不寫國名", () => {
    expect(REGION_SHAPES["east-asia"].labels.map((label) => label.name)).toEqual(expect.arrayContaining(["日本", "韓國"]));
    expect(REGION_SHAPES.world.labels).toEqual([]);
  });
});
