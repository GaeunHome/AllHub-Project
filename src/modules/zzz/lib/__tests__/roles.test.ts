import { describe, expect, it } from "vitest";
import { defaultRoleSelection, serverLabel } from "../roles";

// 絕區零海外的四個伺服器 HoYoverse 官方的伺服器清單
describe("serverLabel：絕區零伺服器的中文名稱", () => {
  it.each([
    ["prod_gf_us", "美服"],
    ["prod_gf_eu", "歐服"],
    ["prod_gf_jp", "亞服"],
    ["prod_gf_sg", "台港澳服"],
  ])("%s → %s", (region, label) => {
    expect(serverLabel(region)).toBe(label);
  });

  it("星穹鐵道的伺服器代碼不是絕區零的_不套用", () => {
    expect(serverLabel("prod_official_cht")).toBe("prod_official_cht");
  });

  it("認不得的伺服器_用 HoYoLAB 給的 region_name，沒有就原樣顯示", () => {
    expect(serverLabel("prod_gf_moon", "Moon")).toBe("Moon");
    expect(serverLabel("prod_gf_moon")).toBe("prod_gf_moon");
  });
});

const role = (uid: string, level: number | null) => ({ uid, level });

describe("defaultRoleSelection：預設勾等級最高的那個", () => {
  it("挑等級最高的；同等級挑前面的；讀不到等級挑第一個；沒有角色是空的", () => {
    expect(defaultRoleSelection([role("a", 40), role("b", 60), role("c", 60)])).toEqual(["b"]);
    expect(defaultRoleSelection([role("a", null), role("b", null)])).toEqual(["a"]);
    expect(defaultRoleSelection([])).toEqual([]);
  });
});
