import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { declarationOf, stylesheetRules } from "@/dev/stylesheet";
import { markup, textOf } from "@/dev/test-helpers";
import { parseAgentDetail } from "../../lib/agents";
import { AgentDetailView } from "../components/agent-detail";

const sub = (name: string, id: number, level: number, valid: boolean) => ({ property_name: name, property_id: id, base: "4.8%", level, valid, add: level - 1 });
const disc = (slot: number, properties: unknown[]) => ({
  id: slot,
  level: 15,
  name: `啄木鳥電音[${slot}]`,
  rarity: "S",
  equipment_type: slot,
  main_properties: [{ property_name: "生命值", property_id: 11103, base: "2200" }],
  properties,
  equip_suit: { suit_id: 1, name: "啄木鳥電音", own: 2, desc1: "", desc2: "" },
});
const detail = (plan: unknown) =>
  parseAgentDetail(
    {
      avatar_list: [
        {
          id: 1191,
          name_mi18n: "艾蓮",
          rarity: "S",
          level: 60,
          rank: 1,
          element_type: 202,
          avatar_profession: 1,
          role_vertical_painting_url: "https://act-webstatic.hoyoverse.com/v.png",
          properties: [],
          skills: [],
          equip: [disc(1, [sub("暴擊率", 20103, 4, true), sub("防禦力", 13103, 2, false)]), disc(2, [sub("暴擊傷害", 21103, 1, true)])],
          equip_plan_info: plan,
        },
      ],
    },
    1191,
  ).agent!;

describe("代理人詳情的驅動光碟評分（跟星穹鐵道的遺器總評一樣寫等級字母）", () => {
  const PLAN = { equip_rating_score: 80.43, valid_property_cnt: 5, plan_effective_property_list: [{ name: "暴擊率", full_name: "暴擊率" }] };
  const rendered = async (plan: unknown) => markup(createElement(AgentDetailView, { agent: detail(plan) }));

  it("等級照 HoYoLAB 的代碼寫成社群工具的寫法（ER_S_Plus 是 S+），畫面上不出現 ER_ 代碼", async () => {
    const html = await rendered({ ...PLAN, equip_rating: "ER_S_Plus" });

    expect(textOf(html, { spaced: true })).toMatch(/(^|\s)S\+(\s|$)/);
    expect(html).not.toContain("ER_");
  });

  it("最高的 ER_SSS_Plus_Crown 是 SSS+ 加一頂皇冠", async () => {
    const html = await rendered({ ...PLAN, equip_rating: "ER_SSS_Plus_Crown" });

    expect(textOf(html, { spaced: true })).toMatch(/(^|\s)SSS\+(\s|$)/);
    expect(html).toContain("crown");
    expect(html).not.toContain("ER_");
  });

  it("HoYoLAB 還沒評分（ER_Default、0 分、只有 type）_不畫總評，也不畫每一片的命中次數", async () => {
    const rated = await rendered({ ...PLAN, equip_rating: "ER_S" });
    for (const plan of [{ ...PLAN, equip_rating: "ER_Default", equip_rating_score: 0 }, { type: 1 }]) {
      const html = await rendered(plan);

      expect(html).not.toContain("ER_");
      expect(html).not.toContain("data-grade");
      expect(html.length).toBeLessThan(rated.length);
    }
  });
});

describe("代理人詳情的立繪", () => {
  // 發生過的 HoYoLAB 的立繪是寬 684 高 356 的橫幅胸像 放進直式的框只佔底部 上面空一大片 角色看起來歪一邊
  it("讀不到百科時退回的胸像：框的長寬比跟 HoYoLAB 的立繪一樣（684×356），各種寬度都不換比例，整張圖剛好鋪滿", () => {
    const frames = stylesheetRules().filter(({ selectors }) => selectors.includes(".zzz-portrait"));

    expect(frames.map(({ body }) => declarationOf(body, "aspect-ratio"))).toEqual(["684 / 356"]);
    expect(frames.map(({ body }) => body).join("")).not.toMatch(/aspect-\[/);
  });

  // 站長要全身 戰績的胸像只到腰 百科的官方立繪是透明底的全身圖 CDN 縮成 900x1420
  it("全身立繪的舞台：手機滿寬、比例跟縮好的立繪一樣（900×1420）；寬螢幕跟可視高度一樣高、捲動時固定；圖用 contain 整張放進去不裁切", () => {
    const rules = stylesheetRules();
    const stage = rules.filter(({ selectors }) => selectors.includes(".zzz-stage"));
    const art = rules.filter(({ selectors }) => selectors.includes(".zzz-stage-art"));

    expect(stage.map(({ body }) => declarationOf(body, "aspect-ratio"))).toContain("900 / 1420");
    expect(stage.map(({ body }) => declarationOf(body, "position"))).toContain("sticky");
    expect(art.map(({ body }) => declarationOf(body, "object-fit"))).toEqual(["contain"]);
  });
});
