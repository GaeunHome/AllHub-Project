import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { filterAgents, parseAgentDetail, parseAgents, sortAgents, withoutStyleTags, type AgentSummary } from "../agents";
import { elementOf, knownElement, professionOf, statIconOf } from "../game-icons";

// 欄位依 genshin.py 的 ZZZPartialAgent 與 ZZZFullAgent 還沒用真實帳號驗證
const basic = (overrides: Record<string, unknown> = {}) => ({
  id: 1011,
  level: 60,
  name_mi18n: "安比",
  full_name_mi18n: "安比・德瑪拉",
  element_type: 203,
  sub_element_type: 0,
  camp_name_mi18n: "狡兔屋",
  avatar_profession: 2,
  rarity: "A",
  rank: 2,
  role_square_url: "https://act-webstatic.hoyoverse.com/game_record/zzz/role_square_avatar/1011.png",
  ...overrides,
});

describe("屬性與職業的對照（HoYoLAB 的編號）", () => {
  it.each([
    [200, 0, "物理", "physical"],
    [201, 0, "火", "fire"],
    [202, 0, "冰", "ice"],
    [203, 0, "電", "electric"],
    [205, 0, "以太", "ether"],
    [202, 1, "烈霜", "frost"],
  ])("element_type %i sub %i → %s", (type, sub, name, file) => {
    expect(elementOf(type, sub)).toEqual({ name, icon: `/icons/zzz/element/${file}.svg` });
  });

  it("認不得的編號_寫文字、沒有圖示（畫面退回文字標籤）", () => {
    expect(elementOf(204, 0)).toEqual({ name: null, icon: null });
    expect(elementOf(null, null)).toEqual({ name: null, icon: null });
  });

  it.each([
    [1, "強攻", "attack"],
    [2, "擊破", "stun"],
    [3, "異常", "anomaly"],
    [4, "支援", "support"],
    [5, "防護", "defense"],
    [6, "命破", "rupture"],
    // 真實回應出現過 官方百科的特性寫鋒御 例如挽晝 克拉蕾
    [7, "鋒御", "armorer"],
  ])("avatar_profession %i → %s", (id, name, file) => {
    expect(professionOf(id)).toEqual({ name, icon: `/icons/zzz/specialty/${file}.png` });
  });

  it("職業 8 這類認不得的_沒有名稱與圖示", () => {
    expect(professionOf(8)).toEqual({ name: null, icon: null });
  });

  it("sub_element_type 5（真實回應裡的鋒御代理人）_官方百科照主屬性寫，畫面也照主屬性，不算認不得", () => {
    expect(elementOf(201, 5)).toEqual({ name: "火", icon: "/icons/zzz/element/fire.svg" });
    expect(elementOf(203, 5)).toEqual({ name: "電", icon: "/icons/zzz/element/electric.svg" });
    expect(knownElement(201, 5)).toBe(true);
  });

  it("屬性的名稱對到圖示；認不得的沒有圖示", () => {
    expect(statIconOf("暴擊率")).toBe("/icons/zzz/stat/crit-rate.svg");
    expect(statIconOf("異常精通")).toBe("/icons/zzz/stat/anomaly-proficiency.svg");
    expect(statIconOf("冰屬性傷害加成")).toBe("/icons/zzz/element/ice.svg");
    expect(statIconOf("某個新屬性")).toBeNull();
  });

  it("對照到的圖示檔都在 public/icons/zzz/，資料夾裡也沒有沒用到的檔", () => {
    const used = new Set<string>();
    for (const [type, sub] of [[200, 0], [201, 0], [202, 0], [203, 0], [205, 0], [202, 1]]) used.add(elementOf(type, sub).icon!);
    for (let id = 1; id <= 7; id += 1) used.add(professionOf(id).icon!);
    for (const name of ["生命值", "攻擊力", "防禦力", "衝擊力", "暴擊率", "暴擊傷害", "異常掌控", "異常精通", "穿透率", "穿透值", "能量自動回復", "貫穿力"]) used.add(statIconOf(name)!);
    const root = new URL("../../../../../public", import.meta.url);
    const files = fs.readdirSync(new URL("icons/zzz/", `${root.href}/`), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(png|svg)$/.test(e.name));
    const onDisk = new Set(files.map((e) => `/icons/zzz/${e.parentPath.split("icons/zzz/")[1]}/${e.name}`));

    expect([...used].filter((icon) => !onDisk.has(icon))).toEqual([]);
    expect([...onDisk].filter((icon) => !used.has(icon))).toEqual([]);
  });
});

describe("parseAgents：代理人清單（avatar/basic）", () => {
  it("讀出名稱、等級、意象、稀有度、屬性、職業與方形頭像", () => {
    expect(parseAgents({ avatar_list: [basic()] })).toEqual({
      agents: [
        {
          id: 1011,
          name: "安比",
          level: 60,
          rank: 2,
          rarity: "A",
          element: { name: "電", icon: "/icons/zzz/element/electric.svg" },
          profession: { name: "擊破", icon: "/icons/zzz/specialty/stun.png" },
          image: "https://act-webstatic.hoyoverse.com/game_record/zzz/role_square_avatar/1011.png",
        },
      ],
      unknown: [],
      missing: [],
    });
  });

  it("沒有 id 的略過；認不得的屬性與職業記下編號（只記編號）；沒有清單記下欄位路徑", () => {
    const result = parseAgents({ avatar_list: [basic({ id: null }), basic({ id: 1091, element_type: 204, avatar_profession: 8 })] });

    expect(result.agents.map((agent) => agent.id)).toEqual([1091]);
    expect(result.unknown).toEqual(["avatar_profession 8", "element_type 204"]);
    expect(parseAgents({}).missing).toEqual(["avatar_list"]);
  });
});

const summary = (id: number, level: number | null, rarity: "S" | "A" | "B" | null, element = "電", profession = "擊破"): AgentSummary => ({
  id,
  name: `代理人 ${id}`,
  level,
  rank: 0,
  rarity,
  element: { name: element, icon: null },
  profession: { name: profession, icon: null },
  image: null,
});

describe("代理人的排序與篩選", () => {
  it("等級高的在前；同等級 S 在 A 前；再照 id", () => {
    const sorted = sortAgents([summary(3, 50, "S"), summary(1, 60, "A"), summary(2, 60, "S"), summary(4, null, "S")]);

    expect(sorted.map((agent) => agent.id)).toEqual([2, 1, 3, 4]);
  });

  it("篩選稀有度、屬性與職業；沒選就是全部", () => {
    const agents = [summary(1, 60, "S", "電", "擊破"), summary(2, 60, "A", "火", "強攻"), summary(3, 60, "S", "火", "強攻")];

    expect(filterAgents(agents, {}).map((a) => a.id)).toEqual([1, 2, 3]);
    expect(filterAgents(agents, { rarity: "S", element: "火" }).map((a) => a.id)).toEqual([3]);
    expect(filterAgents(agents, { profession: "擊破" }).map((a) => a.id)).toEqual([1]);
  });
});

const DETAIL_JSON = {
  avatar_list: [
    {
      ...basic({ id: 1191, name_mi18n: "艾蓮", element_type: 202, sub_element_type: 0, avatar_profession: 1, rarity: "S", rank: 1 }),
      role_vertical_painting_url: "https://act-webstatic.hoyoverse.com/game_record/zzz/role_vertical_painting/1191.png",
      vertical_painting_color: "#2E5FAE",
      properties: [
        { property_name: "生命值", property_id: 1, base: "7673", add: "+2128", final: "9801" },
        { property_name: "暴擊率", property_id: 5, base: "19.4%", add: "+42%", final: "61.4%" },
      ],
      skills: [
        { level: 12, skill_type: 0, items: [] },
        { level: 9, skill_type: 1, items: [] },
        { level: 11, skill_type: 2, items: [] },
        { level: 10, skill_type: 3, items: [] },
        { level: 7, skill_type: 5, items: [] },
        { level: 8, skill_type: 6, items: [] },
      ],
      weapon: {
        id: 14119,
        level: 60,
        name: "深海訪客",
        star: 1,
        icon: "https://act-webstatic.hoyoverse.com/game_record/zzz/weapon/14119.png",
        rarity: "S",
        main_properties: [{ property_name: "基礎攻擊力", property_id: 12101, base: "713" }],
        properties: [{ property_name: "暴擊率", property_id: 20103, base: "24%" }],
        talent_title: "冰海之息",
        talent_content: "冰屬性傷害提高<color=#2BAD00>25%</color>。\n普通攻擊命中時…",
      },
      equip: [
        {
          id: 32301,
          level: 15,
          name: "啄木鳥電音[1]",
          icon: "https://act-webstatic.hoyoverse.com/game_record/zzz/suit/32301.png",
          rarity: "S",
          equipment_type: 1,
          main_properties: [{ property_name: "生命值", property_id: 11103, base: "2200" }],
          properties: [
            { property_name: "暴擊率", property_id: 20103, base: "7.2%", level: 3, valid: true },
            { property_name: "防禦力", property_id: 13103, base: "15", level: 1, valid: false },
          ],
          equip_suit: { suit_id: 32300, name: "啄木鳥電音", own: 4, desc1: "暴擊率提高<color=#2BAD00>8%</color>。", desc2: "普通攻擊…" },
        },
        {
          id: 31302,
          level: 15,
          name: "極地重金屬[2]",
          icon: null,
          rarity: "S",
          equipment_type: 2,
          main_properties: [{ property_name: "攻擊力", property_id: 12103, base: "316" }],
          properties: [],
          equip_suit: { suit_id: 31300, name: "極地重金屬", own: 2, desc1: "冰屬性傷害提高 10%。", desc2: "…" },
        },
      ],
    },
  ],
  // 真實回應的形狀 代理人 id 對到 HoYoWiki 的代理人頁
  avatar_wiki: { "1191": "https://wiki.hoyolab.com/pc/zzz/entry/312" },
};

describe("withoutStyleTags：說明文字的顏色標籤（逐字掃，不用 regex 替換）", () => {
  it("拿掉 <color=…> 與 </color>，文字照留", () => {
    expect(withoutStyleTags("冰屬性傷害提高<color=#2BAD00>25%</color>。")).toBe("冰屬性傷害提高25%。");
  });

  it("不是標籤的 < 與 > 照留（例如數值比較）", () => {
    expect(withoutStyleTags("生命值<50% 時，攻擊力 >10%")).toBe("生命值<50% 時，攻擊力 >10%");
    expect(withoutStyleTags("未完的 <color=#fff")).toBe("未完的 <color=#fff");
  });

  it("疊在一起的標籤_裡面那個也拿掉，剩下的只是字", () => {
    expect(withoutStyleTags("<<color=#fff>b>")).toBe("<b>");
    expect(withoutStyleTags("<color=#fff><color=#000>X</color></color>")).toBe("X");
  });
});

describe("parseAgentDetail：代理人詳情（avatar/info）", () => {
  it("讀出立繪、底色、技能（照遊戲的順序）、音擎、屬性、驅動光碟與套裝效果；說明文字拿掉顏色標籤", () => {
    const { agent, missing } = parseAgentDetail(DETAIL_JSON, 1191);

    expect(missing).toEqual([]);
    expect(agent).toMatchObject({
      id: 1191,
      name: "艾蓮",
      rarity: "S",
      element: { name: "冰" },
      profession: { name: "強攻" },
      portrait: "https://act-webstatic.hoyoverse.com/game_record/zzz/role_vertical_painting/1191.png",
      paintingColor: "#2E5FAE",
      stats: [
        { name: "生命值", value: "9801" },
        { name: "暴擊率", value: "61.4%" },
      ],
      weapon: { name: "深海訪客", level: 60, refine: 1, rarity: "S", main: { name: "基礎攻擊力", value: "713" }, sub: { name: "暴擊率", value: "24%" }, effectTitle: "冰海之息", effect: "冰屬性傷害提高25%。\n普通攻擊命中時…" },
    });
    expect(agent!.skills.map((skill) => [skill.label, skill.level])).toEqual([
      ["普通攻擊", 12],
      ["閃避", 11],
      ["支援技", 8],
      ["特殊技", 9],
      ["連攜技", 10],
      ["核心技", 7],
    ]);
  });

  it("驅動光碟：位置 01–06、主屬性、副屬性的有效詞條與強化次數（level 推定含初始那一次）", () => {
    const { agent } = parseAgentDetail(DETAIL_JSON, 1191);

    expect(agent!.discs[0]).toEqual({
      slot: 1,
      name: "啄木鳥電音[1]",
      setName: "啄木鳥電音",
      icon: "https://act-webstatic.hoyoverse.com/game_record/zzz/suit/32301.png",
      level: 15,
      rarity: "S",
      main: { name: "生命值", value: "2200" },
      subs: [
        { name: "暴擊率", value: "7.2%", upgrades: 2, valid: true },
        { name: "防禦力", value: "15", upgrades: 0, valid: false },
      ],
      hits: 3,
    });
  });

  it("套裝效果：照穿的件數列 2 件與 4 件，件數夠了才算生效", () => {
    const { agent } = parseAgentDetail(DETAIL_JSON, 1191);

    expect(agent!.sets).toEqual([
      { name: "啄木鳥電音", count: 4, two: "暴擊率提高8%。", four: "普通攻擊…" },
      { name: "極地重金屬", count: 2, two: "冰屬性傷害提高 10%。", four: "…" },
    ]);
  });

  it("百科頁：avatar_wiki 對到這個代理人的網址，取最後的 entry id（全身立繪從那裡讀）", () => {
    expect(parseAgentDetail(DETAIL_JSON, 1191).agent).toMatchObject({ wikiEntry: 312, skinName: null });
  });

  it("百科頁對不到這個代理人（新角色還沒有頁面、網址格式不對）_null，畫面退回胸像；整個 avatar_wiki 不見才記少了欄位", () => {
    const noEntry = { ...DETAIL_JSON, avatar_wiki: { "1091": "https://wiki.hoyolab.com/pc/zzz/entry/537" } };
    expect(parseAgentDetail(noEntry, 1191)).toMatchObject({ agent: { wikiEntry: null }, missing: [] });
    const odd = { ...DETAIL_JSON, avatar_wiki: { "1191": "https://wiki.hoyolab.com/pc/zzz/home" } };
    expect(parseAgentDetail(odd, 1191).agent!.wikiEntry).toBeNull();
    const noWiki = { avatar_list: DETAIL_JSON.avatar_list };
    expect(parseAgentDetail(noWiki, 1191)).toMatchObject({ agent: { wikiEntry: null }, missing: ["avatar_wiki"] });
  });

  it("換了造型：skin_list 裡網址跟目前的立繪一樣、不是原版的那一筆就是現在的造型；穿原版或沒有清單_null", () => {
    const skins = (current: string) => ({
      ...DETAIL_JSON,
      avatar_list: [
        {
          ...DETAIL_JSON.avatar_list[0],
          role_vertical_painting_url: current,
          skin_list: [
            { skin_id: 1, skin_name: "艾蓮", skin_vertical_painting_url: "https://act-webstatic.hoyoverse.com/game_record/zzzv2/role_vertical_painting/role_vertical_painting_1191.png", is_original: true },
            { skin_id: 3, skin_name: "夏日浪潮", skin_vertical_painting_url: "https://act-webstatic.hoyoverse.com/game_record/zzzv2/role_vertical_painting/role_vertical_painting_1191_3119101.png", is_original: false },
          ],
        },
      ],
    });

    expect(parseAgentDetail(skins("https://act-webstatic.hoyoverse.com/game_record/zzzv2/role_vertical_painting/role_vertical_painting_1191_3119101.png"), 1191).agent!.skinName).toBe("夏日浪潮");
    expect(parseAgentDetail(skins("https://act-webstatic.hoyoverse.com/game_record/zzzv2/role_vertical_painting/role_vertical_painting_1191.png"), 1191).agent!.skinName).toBeNull();
    expect(parseAgentDetail(DETAIL_JSON, 1191).agent!.skinName).toBeNull();
  });

  it("清單裡沒有這個代理人（沒擁有或 id 不對）_null；立繪底色不是色碼_null", () => {
    expect(parseAgentDetail(DETAIL_JSON, 9999).agent).toBeNull();
    const odd = { avatar_list: [{ ...DETAIL_JSON.avatar_list[0], vertical_painting_color: "red;background:url(x)" }] };
    expect(parseAgentDetail(odd, 1191).agent!.paintingColor).toBeNull();
  });
});

// 官方評分附在 avatar/info 的 equip_plan_info 欄位與等級代碼照公開的國際服真實回應 level 是 1 加 add
describe("parseAgentDetail：驅動光碟評分（HoYoLAB 自己算好的 equip_plan_info，站長要的「跟崩鐵一樣的評分」）", () => {
  const withPlan = (plan: unknown, properties?: unknown[]) => {
    const [agent] = DETAIL_JSON.avatar_list;
    const equip = properties ? [{ ...agent.equip[0], properties }, agent.equip[1]] : agent.equip;
    return { avatar_list: [{ ...agent, equip, equip_plan_info: plan }] };
  };
  const PLAN = {
    type: 1,
    valid_property_cnt: 21,
    plan_only_special_property: false,
    equip_rating: "ER_S",
    equip_rating_score: 77.17,
    plan_effective_property_list: [
      { id: 12102, name: "攻擊力", full_name: "攻擊力百分比", system_id: 121, is_select: true },
      { id: 20103, name: "暴擊率", full_name: "暴擊率", system_id: 201, is_select: true },
      { id: 21103, name: "暴擊傷害", system_id: 211, is_select: true },
    ],
  };
  const gradeOf = (code: string) => parseAgentDetail(withPlan({ ...PLAN, equip_rating: code }), 1191);

  it("總評的等級是 equip_rating 去掉 ER_ 前綴（不把 ER_S 這種代碼直接寫在畫面上），另外有連續分數與有效詞條命中次數", () => {
    expect(parseAgentDetail(withPlan(PLAN), 1191).agent!.rating).toMatchObject({ grade: { rank: "S", plus: false, crown: false }, score: 77.17, hits: 21 });
  });

  it.each([
    ["ER_C", { rank: "C", plus: false, crown: false }],
    ["ER_B", { rank: "B", plus: false, crown: false }],
    ["ER_A", { rank: "A", plus: false, crown: false }],
    ["ER_S_Plus", { rank: "S", plus: true, crown: false }],
    ["ER_SS", { rank: "SS", plus: false, crown: false }],
    ["ER_SS_Plus", { rank: "SS", plus: true, crown: false }],
    ["ER_SSS", { rank: "SSS", plus: false, crown: false }],
    ["ER_SSS_Plus", { rank: "SSS", plus: true, crown: false }],
    ["ER_SSS_Plus_Crown", { rank: "SSS", plus: true, crown: true }],
  ])("真實回應的等級 %s 都認得，不記 log", (code, grade) => {
    const { agent, unknown } = gradeOf(code);

    expect(agent!.rating!.grade).toEqual(grade);
    expect(unknown).toEqual([]);
  });

  it("有效詞條用 full_name：攻擊力百分比的 name 只是「攻擊力」，跟固定值分不出來；沒有 full_name 才用 name", () => {
    expect(parseAgentDetail(withPlan(PLAN), 1191).agent!.rating!.effective).toEqual(["攻擊力百分比", "暴擊率", "暴擊傷害"]);
  });

  it("每一片的有效詞條命中次數：有效的副屬性的 level 加總（level 含初始那一次）", () => {
    const { agent } = parseAgentDetail(withPlan(PLAN), 1191);

    expect(agent!.discs.map((disc) => disc.hits)).toEqual([3, 0]);
  });

  it("副屬性有 add 時強化次數照 add（level 是 1 加 add），沒有 add 才用 level 減 1", () => {
    const { agent } = parseAgentDetail(
      withPlan(PLAN, [
        { property_name: "暴擊率", property_id: 20103, base: "12%", level: 5, valid: true, system_id: 20, add: 4 },
        { property_name: "暴擊傷害", property_id: 21103, base: "4.8%", level: 1, valid: true, system_id: 21, add: 0 },
      ]),
      1191,
    );

    expect(agent!.discs[0].subs.map((sub) => sub.upgrades)).toEqual([4, 0]);
    expect(agent!.discs[0].hits).toBe(6);
  });

  it("沒有評分（沒有 equip_plan_info、只有 type、等級是空字串）_null，畫面不畫總評", () => {
    expect(parseAgentDetail(withPlan(undefined), 1191).agent!.rating).toBeNull();
    expect(parseAgentDetail(withPlan({ type: 1 }), 1191).agent!.rating).toBeNull();
    expect(parseAgentDetail(withPlan({ ...PLAN, equip_rating: "", equip_rating_score: 0 }), 1191).agent!.rating).toBeNull();
  });

  it("真實回應的 ER_Default（分數 0、命中次數照樣有）是還沒評分_null，不記 log", () => {
    const { agent, unknown } = parseAgentDetail(withPlan({ ...PLAN, equip_rating: "ER_Default", equip_rating_score: 0, valid_property_cnt: 4 }), 1191);

    expect(agent!.rating).toBeNull();
    expect(unknown).toEqual([]);
  });

  it("認不得的等級格式_不畫字母、記進 unknown 給 log；分數與命中次數照留", () => {
    const { agent, unknown } = gradeOf("rating-x");

    expect(agent!.rating).toMatchObject({ grade: null, score: 77.17, hits: 21 });
    expect(unknown).toContain("equip_rating rating-x");
  });
});
