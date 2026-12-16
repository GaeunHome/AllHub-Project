import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { declarationOf, stylesheetRules } from "@/dev/stylesheet";
import { markup, textOf } from "@/dev/test-helpers";
import type { Relic, StarrailCharacter } from "../../../lib/characters";
import { CharacterBrowser } from "../character-browser";
import { CharacterDetail } from "../character-detail";
import { CharacterTile } from "../character-tile";

const IMG = "http://mock/img";
const ICONS = "/icons/starrail";

const relic: Relic = {
  id: 61041,
  pos: 1,
  name: "天才的超距遙感",
  level: 15,
  rarity: 5,
  icon: `${IMG}/relic.png`,
  // 主屬性也給 times 畫面要自己略過主屬性 不能靠資料剛好是 0
  mainStat: { type: 27, name: "生命值", value: "705", times: 3, icon: `${ICONS}/property/max-hp.png` },
  subStats: [
    { type: 52, name: "暴擊率", value: "3.2%", times: 1, icon: `${ICONS}/property/critical-chance.png` },
    { type: 53, name: "暴擊傷害", value: "12.9%", times: 3, icon: `${ICONS}/property/critical-damage.png` },
    { type: 33, name: "攻擊力", value: "4.3%", times: 2, icon: `${ICONS}/property/attack.png` },
    // 換算是強化 6 次 超過 +15 遺器的 5 次
    // 畫面照資料寫 推定或資料有誤時才看得出來
    { type: 51, name: "速度", value: "8", times: 7, icon: null },
  ],
};

const seele = (overrides: Partial<StarrailCharacter> = {}): StarrailCharacter => ({
  id: 1102,
  name: "希兒",
  level: 80,
  eidolon: 2,
  rarity: 5,
  element: "quantum",
  elementIcon: `${ICONS}/element/quantum.png`,
  path: 2,
  pathIcon: `${ICONS}/path/hunt.png`,
  icon: `${IMG}/icon.png`,
  image: `${IMG}/image.png`,
  lightCone: null,
  relics: [relic],
  eidolons: [],
  stats: [{ type: 1, name: "生命值", icon: `${ICONS}/property/max-hp.png`, base: "931", add: "+1209", final: "2140" }],
  traces: [],
  ...overrides,
});

const detail = (character = seele()) => markup(CharacterDetail({ character, titleId: "title", onClose: () => {} }));
const tile = (character = seele()) => markup(CharacterTile({ character, onSelect: () => {} }));
/** 遺器卡片裡某一條副詞條的 markup 也就是裡面沒有其他 li 的最內層 li */
const statRow = (markup: string, name: string) =>
  [...markup.matchAll(/<li[^>]*>(?:(?!<\/?li[\s>]).)*<\/li>/g)].map((m) => m[0]).find((li) => li.includes(`>${name}<`)) ?? "";
/** 主屬性那一行 也就是數值是 705 的那個 p */
const mainStatRow = (markup: string) => [...markup.matchAll(/<p[^>]*>(?:(?!<\/?p[\s>]).)*<\/p>/g)].map((m) => m[0]).find((p) => p.includes(">705<")) ?? "";
/** 畫面上的 +N 報讀器改念 sr-only 的強化 N 次 */
const upgradeText = (row: string) => row.match(/<span aria-hidden="true"[^>]*>(\+\d+)<\/span>/)?.[1] ?? null;
const classesOf = (markup: string, pattern: RegExp) => markup.match(pattern)?.[1].split(/\s+/) ?? [];

describe("角色詳情：版面", () => {
  it("視窗是滿版的大面板（Dialog 的 size=full），套星空主題與切角；尺寸不再自己另寫一套", () => {
    const html = markup(createElement(CharacterBrowser, { characters: [seele()], fetchedLabel: "今天 14:05" }));

    expect(html.match(/<dialog[^>]*>/)![0]).toContain('class="dialog dialog-full sr-dialog"');
  });

  it("右欄依自己的寬度分欄（容器查詢）：寬的時候面板與光錐、星魂並排，遺器與行跡排成三欄", () => {
    const markup = detail(seele({ traces: [{ kind: "skill", name: "普攻", typeLabel: "普攻", level: 6, activated: true, icon: null }] }));
    const content = classesOf(markup, /<\/header><div class="([^"]*)"/);
    const relics = classesOf(markup, /<ul class="([^"]*)"><li class="sr-panel/);

    expect(content).toContain("@container");
    expect(classesOf(markup, /<\/header><div class="[^"]*"><div class="([^"]*)"/)).toContain("@3xl:grid-cols-2");
    expect(relics).toEqual(expect.arrayContaining(["@lg:grid-cols-2", "@3xl:grid-cols-3"]));
    expect(relics.filter((c) => c.startsWith("sm:"))).toEqual([]);
  });

  // 站長選的 手機上第一個畫面就是人物加名字 不另外一條標題列擋在立繪上面
  it("手機上名字疊在立繪下方：標題列跟立繪排在同一格、靠下；寬螢幕的標題列照舊在右欄頂端", () => {
    const html = detail();
    const header = html.match(/<header class="([^"]*)"/)?.[1].split(/\s+/) ?? [];
    const onPhone = (selector: string) => stylesheetRules().find(({ selectors, at }) => selectors.includes(selector) && !at.some((outer) => outer.includes("lg")))?.body ?? "";

    expect(header).toContain("sr-detail-head");
    expect(declarationOf(onPhone(".sr-detail-head"), "grid-area")).toBe("1 / 1");
    expect(declarationOf(onPhone(".sr-stage"), "grid-area")).toBe("1 / 1");
    expect(declarationOf(onPhone(".sr-detail-head"), "align-self")).toBe("end");
    expect(html.match(/<h3[^>]*id="title"[^>]*>([^<]*)</)?.[1]).toBe("希兒");
  });

  it("標題的 id 只有一個（視窗的 aria-labelledby 用）；關閉鈕手機與寬螢幕各一個，各自只在一邊看得到", () => {
    const html = detail();
    const closes = [...html.matchAll(/<button[^>]*aria-label="關閉"[^>]*>/g)].map((m) => m[0]);
    const phoneBar = stylesheetRules().find(({ selectors, at }) => selectors.includes(".sr-detail-close-bar") && at.some((outer) => outer.includes("lg")))?.body ?? "";

    expect(html.match(/id="title"/g)).toHaveLength(1);
    expect(closes).toHaveLength(2);
    expect(html).toMatch(/<div class="sr-detail-close-bar"><button[^>]*aria-label="關閉"/);
    expect(declarationOf(phoneBar, "display")).toBe("none");
    expect(closes.filter((button) => button.includes("max-lg:hidden"))).toHaveLength(1);
  });

  it("立繪整張完整，不另外放大裁切：沒有「看全圖」與「放大人物」的切換（站長的決定）", () => {
    const text = textOf(detail());

    expect(text).not.toContain("看全圖");
    expect(text).not.toContain("放大人物");
  });

  // 發生過的 立繪是 750x1624 的插畫 左右切齊畫布 放在比它寬的舞台中間 左右露出硬邊 有白霧的角色像兩條白邊
  it("舞台的比例跟 HoYoLAB 的立繪一樣（750×1624 的畫布只裁掉上面 5% 與下面 15% 的透明空白），插畫的左右邊就是舞台的邊", () => {
    const rules = stylesheetRules();
    const stage = rules.filter(({ selectors }) => selectors.includes(".sr-stage"));
    const art = rules.filter(({ selectors }) => selectors.includes(".sr-stage-art"));

    expect(stage.map(({ body }) => declarationOf(body, "aspect-ratio"))).toContain("750 / 1299");
    expect(art.map(({ body }) => [declarationOf(body, "object-fit"), declarationOf(body, "object-position")])).toEqual([["cover", "50% 25%"]]);
  });
});

describe("角色詳情：遺器副詞條的強化次數", () => {
  it("強化過的副詞條寫「+N」（times 推定含初始那一次，強化次數 = times − 1）；title 與報讀器寫「強化 N 次」，不再畫三角形", () => {
    const row = statRow(detail(), "暴擊傷害");

    expect(upgradeText(row)).toBe("+2");
    expect(row).toContain('title="強化 2 次"');
    expect(row).toContain('<span class="sr-only">強化 2 次</span>');
    expect(row).not.toContain("sr-upgrade");
  });

  it("只強化 1 次（times 是 2）_寫 +1", () => {
    const row = statRow(detail(), "攻擊力");

    expect(upgradeText(row)).toBe("+1");
    expect(row).toContain('title="強化 1 次"');
  });

  it("沒強化過（times 是 1）_不寫 +N，也沒有「強化」字樣", () => {
    const row = statRow(detail(), "暴擊率");

    expect(row).not.toContain("強化");
    expect(textOf(row)).not.toMatch(/\+\d/);
  });

  it("+N 緊貼在數值左邊，數值跟主屬性一樣靠右對齊；文字不像圖形會撐開欄寬，資料給多少就寫多少（times 7 寫 +6）", () => {
    const row = statRow(detail(), "暴擊傷害");

    expect(row.indexOf(">+2<")).toBeGreaterThan(-1);
    expect(row.indexOf(">+2<")).toBeLessThan(row.indexOf(">12.9%<"));
    expect(upgradeText(statRow(detail(), "速度"))).toBe("+6");
  });

  it("主屬性不顯示強化次數（即使 times 大於 1）", () => {
    const row = mainStatRow(detail());

    expect(row).toContain(">生命值<");
    expect(row).not.toContain("強化");
    expect(textOf(row)).not.toMatch(/\+\d/);
  });
});

describe("角色詳情：遊戲圖示", () => {
  it("面板與遺器詞條的名稱前是內建的屬性圖示（lib 組好的站內路徑）", () => {
    const markup = detail();

    for (const icon of ["max-hp", "critical-chance", "critical-damage", "attack"]) expect(markup).toContain(`src="${ICONS}/property/${icon}.png"`);
  });

  it("屬性與命途用內建的遊戲圖示；旁邊已經寫了名稱，圖示不再讓報讀器念一次", () => {
    const markup = detail();

    expect(markup).toContain(`src="${ICONS}/element/quantum.png"`);
    expect(markup).toContain(`src="${ICONS}/path/hunt.png"`);
    expect(markup).not.toContain('aria-label="量子"');
    expect(textOf(markup)).toContain("量子");
    expect(textOf(markup)).toContain("巡獵");
  });

  it("沒有屬性圖示（認不得的屬性）_退回屬性色圓加中文第一個字", () => {
    const markup = detail(seele({ elementIcon: null }));

    expect(markup).not.toContain("element/quantum.png");
    expect(markup).toContain(">量</span>");
  });
});

describe("角色格", () => {
  it("屬性與命途用遊戲圖示；方形頭像框，不裁切方形的頭像", () => {
    const markup = tile();

    expect(markup).toContain(`src="${ICONS}/element/quantum.png"`);
    expect(markup).toContain(`src="${ICONS}/path/hunt.png"`);
    expect(markup).toContain("aspect-square");
    expect(markup).not.toContain("aspect-[4/5]");
  });

  it("沒有屬性圖示（認不得的屬性）_退回屬性色圓加中文第一個字", () => {
    expect(tile(seele({ elementIcon: null }))).toContain(">量</span>");
  });
});

describe("遺器評分（使用者要的：照角色需要的副屬性打分，選了等級字母）", () => {
  const rated = (rating: Relic["rating"], relicGrade?: StarrailCharacter["relicGrade"]) =>
    seele({ relicGrade, relics: [{ ...relic, rating, subStats: relic.subStats.map((sub, i) => ({ ...sub, useful: i < 2 })) }] });

  it("每件遺器寫等級，遺器的標題旁寫總評；報讀器念「評分 S」", () => {
    const html = detail(rated({ grade: "S", percent: 55 }, "SS"));

    expect(textOf(html)).toContain("遺器總評");
    expect(textOf(html)).toMatch(/遺器總評\s*SS/);
    expect(textOf(html)).toContain("評分 S");
  });

  it("角色用得到的副詞條標起來（報讀器也念得到），用不到的不標", () => {
    const html = detail(rated({ grade: "S", percent: 55 }, "S"));

    expect(textOf(statRow(html, "暴擊率"))).toContain("角色用得到");
    expect(textOf(statRow(html, "速度"))).not.toContain("角色用得到");
  });

  it("主屬性角色用不到：不給等級，寫主屬性不合", () => {
    const html = detail(rated({ grade: null, wrongMain: true }, "C"));

    expect(textOf(html)).toContain("主屬性不合");
    expect(textOf(html)).not.toContain("評分");
  });

  it("沒有評分（剛推出的角色不在權重表）_不寫總評，也不標副詞條", () => {
    const html = detail();

    expect(textOf(html)).not.toContain("遺器總評");
    expect(textOf(html)).not.toContain("角色用得到");
  });
});
