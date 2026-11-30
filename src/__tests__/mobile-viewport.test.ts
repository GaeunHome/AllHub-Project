import { describe, expect, it, vi } from "vitest";
import { declarationOf, readStylesheet, stylesheetRules, type StylesheetRule } from "@/dev/stylesheet";

// 根版面會載入 Google 字型 測試只看 viewport 所以換成假的
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "font-geist" }), Geist_Mono: () => ({ variable: "font-geist-mono" }), Rajdhani: () => ({ variable: "font-rajdhani" }) }));

const { viewport } = await import("../app/layout");
const rules = stylesheetRules();
const DESKTOP = "@media (min-width: 40rem)";

const valueOf = (selector: string, property: string, keep: (rule: StylesheetRule) => boolean = () => true) =>
  rules
    .filter((rule) => rule.selectors.includes(selector) && keep(rule))
    .map((rule) => declarationOf(rule.body, property))
    .filter(Boolean)
    .at(-1) ?? "";
const atDesktop = (rule: StylesheetRule) => rule.at.includes(DESKTOP);
const onPhone = (rule: StylesheetRule) => !rule.at.some((at) => at.startsWith("@media"));

describe("viewport：iPhone 的瀏海與 Home 指示條", () => {
  it("viewport-fit=cover：不然 iOS 上 env(safe-area-inset-*) 一直是 0，橫放時頁面兩側留白、樣式裡的 safe area 都不會生效", () => {
    expect(viewport.viewportFit).toBe("cover");
  });

  it("網址列的顏色跟頁面底色一樣（globals.css 的 --bg-base），淺色與深色各一個", () => {
    const css = readStylesheet().replace(/\/\*[\s\S]*?\*\//g, "");
    const light = /:root \{[^}]*--bg-base:\s*([^;]+);/.exec(css)?.[1];
    const dark = /@variant dark \{[^}]*--bg-base:\s*([^;]+);/.exec(css)?.[1];

    expect(viewport.themeColor).toEqual([
      { media: "(prefers-color-scheme: light)", color: light },
      { media: "(prefers-color-scheme: dark)", color: dark },
    ]);
  });
});

describe("safe area：橫放時瀏海那一邊、底部的 Home 指示條不蓋到內容", () => {
  it("右下角的通知卡片讓開右邊與底部", () => {
    const region = rules.filter((rule) => rule.selectors.includes(".toast-region")).map((rule) => rule.body).join("\n");

    expect(region).toMatch(/(?:^|\s)right-\[max\(1rem,env\(safe-area-inset-right\)\)\]/);
    expect(region).toMatch(/(?:^|\s)bottom-\[max\(1rem,env\(safe-area-inset-bottom\)\)\]/);
  });

  it("寬螢幕置中的視窗（橫放的手機也是）：滿版的大面板四周讓開 safe area，一般大小的寬度扣掉兩側", () => {
    const inset = valueOf(".dialog-full", "inset", atDesktop);
    const width = valueOf(".dialog", "width", atDesktop);

    for (const side of ["top", "right", "bottom", "left"]) expect(inset).toContain(`env(safe-area-inset-${side})`);
    expect(width).toContain("env(safe-area-inset-left)");
    expect(width).toContain("env(safe-area-inset-right)");
  });

  it("手機從底部升起的視窗與 ⋮ 選單：最下面讓開 Home 指示條", () => {
    const sheetBody = rules.find((rule) => rule.selectors.includes(".dialog-body") && onPhone(rule))?.body ?? "";
    const menu = rules.find((rule) => rule.selectors.includes(".more-menu") && onPhone(rule))?.body ?? "";

    expect(sheetBody).toContain("env(safe-area-inset-bottom)");
    expect(menu).toContain("env(safe-area-inset-bottom)");
  });

  it("觀看頁的頁內全螢幕：影片與字幕讓開四周", () => {
    const stage = valueOf('.player-frame[data-fullscreen="pseudo"] .player-stage', "inset");

    for (const side of ["top", "right", "left", "bottom"]) expect(stage).toContain(`env(safe-area-inset-${side})`);
  });
});
