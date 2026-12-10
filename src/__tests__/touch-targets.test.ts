import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { declarationOf, stylesheetRules, type StylesheetRule } from "@/dev/stylesheet";

// 規則寫在 .claude/rules/ui.md 的高度 手指點的地方至少 44px
// iPhone 聚焦小於 16px 的欄位會自動放大整個畫面
const rules = stylesheetRules();
const TOUCH_REM = 2.75;
const IOS_NO_ZOOM_REM = 1;

const isCoarse = (rule: StylesheetRule) => rule.at.some((at) => /^@media \(pointer: coarse\)$/.test(at));
const isLayered = (rule: StylesheetRule) => rule.at.some((at) => at.startsWith("@layer"));
const remOf = (value: string) => {
  const match = /^(\d+(?:\.\d+)?)rem$/.exec(value);
  return match ? Number(match[1]) : 0;
};
const rulesFor = (selector: string, keep: (rule: StylesheetRule) => boolean = () => true) => rules.filter((rule) => rule.selectors.includes(selector) && keep(rule));

/** 觸控裝置上撐到多高 pointer: coarse 時的 min-height 或透明偽元素的高度 取大的 */
function touchHeight(selector: string): number {
  const coarse = rulesFor(selector, isCoarse).map((rule) => Math.max(remOf(declarationOf(rule.body, "min-height")), remOf(declarationOf(rule.body, "height"))));
  const pseudo = [`${selector}::after`, `${selector}::before`].flatMap((name) => rulesFor(name)).map((rule) => Math.max(remOf(declarationOf(rule.body, "min-height")), remOf(declarationOf(rule.body, "height"))));
  return Math.max(0, ...coarse, ...pseudo);
}

describe("觸控裝置上點得到的範圍至少 44px（ui.md 的高度）", () => {
  it.each([
    [".scene-button", "首頁天氣的「設定」、交通結果的「修改」、旅程的 ⋮"],
    [".trn-side-toggle", "交通側邊欄的收起與展開"],
    [".notice-item-link", "首頁「今天要注意」的每一項"],
    [".trv-leg-link", "旅遊兩站之間的交通連結"],
    [".field-action", "驗證碼標籤旁的「換一張」"],
    [".yt-word", "觀看頁查單字的每一個詞"],
  ])("%s（%s）", (selector) => {
    expect(touchHeight(selector)).toBeGreaterThanOrEqual(TOUCH_REM);
  });
});

describe("觸控裝置上輸入框至少 16px：iPhone 聚焦小於 16px 的欄位會放大整個畫面", () => {
  it("全站的輸入框、下拉選單與多行欄位（.input）在 pointer: coarse 時至少 16px", () => {
    const sizes = rulesFor(".input", isCoarse).map((rule) => remOf(declarationOf(rule.body, "font-size")));

    expect(Math.max(0, ...sizes)).toBeGreaterThanOrEqual(IOS_NO_ZOOM_REM);
  });

  /** 欄位上直接寫的字級 utility 在 utilities 層 只有寫在 @layer 外面的規則蓋得過 */
  const coveredSmallSizes = () =>
    ["text-xs", "text-sm"].filter((utility) => rulesFor(`.input.${utility}`, (rule) => isCoarse(rule) && !isLayered(rule)).some((rule) => remOf(declarationOf(rule.body, "font-size")) >= IOS_NO_ZOOM_REM));

  it("欄位上直接寫了 text-sm 這類比較小的字級時，觸控裝置上照樣蓋回 16px（寫在 @layer 外面才蓋得過 utility）", () => {
    expect(coveredSmallSizes()).toEqual(["text-xs", "text-sm"]);
  });

  it("用 .input 的欄位直接寫的字級，比 16px 小的都在上面蓋得過的清單裡，沒有寫死的 text-[13px] 這類", () => {
    const src = fileURLToPath(new URL("..", import.meta.url));
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"));
    const covered = coveredSmallSizes();
    const problems = files.flatMap((file) => {
      const source = readFileSync(path.join(src, file), "utf8");
      const classLists = [...source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2]).filter((list) => /(?:^|\s)input(?:\s|$)/.test(list));
      return classLists.flatMap((list) => {
        const sizes = list.split(/\s+/).filter((name) => /^text-(?:xs|sm|\[[^\]]+\])$/.test(name));
        return sizes.filter((size) => !covered.includes(size)).map((size) => `${file}：${size}`);
      });
    });

    expect(problems).toEqual([]);
  });
});
