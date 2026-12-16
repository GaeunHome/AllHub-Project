import { describe, expect, it } from "vitest";
import { parseWikiPortrait, resizedWikiImage } from "../wiki";

// 形狀照 HoYoWiki entry_page 的真實回應 畫廊的 data 是 JSON 字串
const ORIGINAL = "https://act-upload.hoyoverse.com/event-ugc-hoyowiki/2024/12/18/297246445/b07bbdaf7c43f04da7f55794bea69969_6281032770702634366.png";
const SKIN = "https://act-upload.hoyoverse.com/event-ugc-hoyowiki/2026/05/06/186855736/509e1ef286050587c1cccdd3ac5ff1fc_7773599505394895110.png";
const SIZE = "x-oss-process=image/resize,w_900/format,webp";

const page = (list: unknown[], extra: unknown[] = []) => ({
  page: {
    id: "537",
    name: "星見雅",
    modules: [
      { name: "屬性", components: [{ component_id: "baseInfo", data: "{}" }] },
      { name: "畫廊", components: [{ component_id: "gallery_character", data: JSON.stringify({ pic: "https://act-upload.hoyoverse.com/card.png", list }) }] },
      ...extra,
    ],
  },
});
const MIYABI = [
  { key: "官方立繪", img: ORIGINAL, imgDesc: "<p>立繪</p>", id: "gallery_character23480" },
  { key: "星見雅·銀庭花信 立繪", img: SKIN, imgDesc: "", id: "gallery_character40100" },
  { key: "星見雅·銀庭花信 待機動畫", img: "https://act-upload.hoyoverse.com/idle.gif", imgDesc: "", id: "gallery_character39127" },
  { key: "星見雅童年設定圖", img: "https://act-upload.hoyoverse.com/child.png", imgDesc: "", id: "gallery_character1" },
];

describe("parseWikiPortrait：HoYoWiki 代理人頁的全身立繪", () => {
  it("原版是畫廊裡第一張標題有「立繪」的（星見雅叫官方立繪），網址加上 CDN 的縮圖參數", () => {
    expect(parseWikiPortrait(page(MIYABI), null)).toEqual({ portrait: `${ORIGINAL}?${SIZE}`, missing: [] });
  });

  it("標題每個人不一樣（簡叫角色立繪）_一樣找得到", () => {
    const jane = [
      { key: "角色立繪", img: ORIGINAL },
      { key: "待機動作", img: "https://act-upload.hoyoverse.com/idle.gif" },
    ];
    expect(parseWikiPortrait(page(jane), null).portrait).toBe(`${ORIGINAL}?${SIZE}`);
  });

  it("換了造型：找標題有造型名稱的立繪；這個造型百科還沒有_用原版的", () => {
    expect(parseWikiPortrait(page(MIYABI), "銀庭花信").portrait).toBe(`${SKIN}?${SIZE}`);
    expect(parseWikiPortrait(page(MIYABI), "夏日浪潮").portrait).toBe(`${ORIGINAL}?${SIZE}`);
  });

  it("原版要是沒有造型的那一張：造型的立繪排在前面也不會被當成原版", () => {
    expect(parseWikiPortrait(page([MIYABI[1], MIYABI[0]]), null).portrait).toBe(`${ORIGINAL}?${SIZE}`);
  });

  it("圖是空的、不是 http 網址的略過，找下一張", () => {
    const list = [{ key: "官方立繪", img: "" }, { key: "角色立繪", img: "javascript:alert(1)" }, { key: "立繪", img: ORIGINAL }];
    expect(parseWikiPortrait(page(list), null).portrait).toBe(`${ORIGINAL}?${SIZE}`);
  });

  it("畫廊裡沒有立繪_null，不算少欄位（新角色還沒上傳）", () => {
    expect(parseWikiPortrait(page([MIYABI[2], MIYABI[3]]), null)).toEqual({ portrait: null, missing: [] });
  });

  it("沒有畫廊、畫廊的 data 不是 JSON、沒有 modules_null，記下少了哪個欄位", () => {
    expect(parseWikiPortrait({ page: { modules: [{ name: "屬性", components: [{ component_id: "baseInfo", data: "{}" }] }] } }, null)).toEqual({ portrait: null, missing: ["page.modules[].gallery_character"] });
    expect(parseWikiPortrait({ page: { modules: [{ components: [{ component_id: "gallery_character", data: "{oops" }] }] } }, null)).toEqual({ portrait: null, missing: ["gallery_character.list"] });
    expect(parseWikiPortrait({ page: {} }, null)).toEqual({ portrait: null, missing: ["page.modules"] });
  });
});

describe("resizedWikiImage：原圖有好幾 MB，請 CDN 縮成 900 寬的 webp", () => {
  it("沒有查詢參數的接 ?，已經有的接 &", () => {
    expect(resizedWikiImage(ORIGINAL)).toBe(`${ORIGINAL}?${SIZE}`);
    expect(resizedWikiImage(`${ORIGINAL}?v=2`)).toBe(`${ORIGINAL}?v=2&${SIZE}`);
  });
});
