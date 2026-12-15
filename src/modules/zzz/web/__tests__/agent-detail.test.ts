import { createElement } from "react";
import { describe, expect, it } from "vitest";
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
  it("總評寫 HoYoLAB 給的等級字母與分數，不寫 ER_S 這種代碼；寫出有效詞條；每一片寫有效詞條命中幾次", async () => {
    const plan = { equip_rating: "ER_S", equip_rating_score: 77.17, valid_property_cnt: 5, plan_effective_property_list: [{ name: "暴擊率" }, { name: "暴擊傷害" }] };
    const text = textOf(await markup(createElement(AgentDetailView, { agent: detail(plan) })), { spaced: true });

    expect(text).toContain("總評 S 77.2 分");
    expect(text).not.toContain("ER_");
    expect(text).toContain("有效詞條：暴擊率、暴擊傷害");
    expect(text).toContain("有效詞條命中 4 次");
    expect(text).toContain("有效詞條命中 1 次");
  });

  it("HoYoLAB 沒算評分_不畫總評，也不畫每一片的命中次數", async () => {
    const text = textOf(await markup(createElement(AgentDetailView, { agent: detail({ type: 1 }) })), { spaced: true });

    expect(text).not.toContain("總評");
    expect(text).not.toContain("命中");
  });
});
