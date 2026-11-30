import { describe, expect, it, vi } from "vitest";
import { readStylesheet } from "@/dev/stylesheet";

// 根版面會載入 Google 字型 測試只看 viewport 所以換成假的
vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "font-geist" }), Geist_Mono: () => ({ variable: "font-geist-mono" }), Rajdhani: () => ({ variable: "font-rajdhani" }) }));

const { viewport } = await import("../app/layout");

// 先拿掉註解 規則前面的註解不能算進選擇器
const css = readStylesheet().replace(/\/\*[\s\S]*?\*\//g, "");
/** 選擇器剛好是這個的規則 與包住它的 @media */
function rulesOf(selector: string) {
  const found: { media: string[]; body: string }[] = [];
  const stack: string[] = [];
  for (const token of css.matchAll(/([^{};]+)\{|\}/g)) {
    if (token[0] === "}") {
      stack.pop();
      continue;
    }
    const head = token[1].trim();
    stack.push(head);
    if (head === selector) found.push({ media: stack.filter((h) => h.startsWith("@media")), body: css.slice(token.index + token[0].length, css.indexOf("}", token.index)) });
  }
  return found;
}
/** 手機上的樣子 不在任何 @media 裡 */
const onPhone = (selector: string) =>
  rulesOf(selector)
    .filter((rule) => rule.media.length === 0)
    .map((rule) => rule.body)
    .join("\n");
const valueOf = (body: string, property: string) => [...body.matchAll(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+);`, "g"))].at(-1)?.[1].trim() ?? "";

describe("鍵盤擋住底部的視窗", () => {
  it("Android Chrome：interactive-widget=resizes-content，鍵盤出來時版面跟著縮小，從底部升起的視窗與 100dvh 都在鍵盤上面", () => {
    expect(viewport.interactiveWidget).toBe("resizes-content");
  });

  it("iOS：手機上從底部升起的視窗照 dialog.tsx 量到的 visualViewport 排，下緣抬到鍵盤上面、上緣跟著 Safari 捲動的位置", () => {
    const sheet = onPhone(".dialog");

    expect(valueOf(sheet, "top")).toBe("var(--dialog-top, 0px)");
    expect(valueOf(sheet, "bottom")).toBe("var(--dialog-keyboard, 0px)");
  });

  it("iOS：高度上限照鍵盤上面看得到的高度算（還是九成），「儲存」不會被擠到鍵盤後面", () => {
    const maxHeight = valueOf(onPhone(".dialog"), "max-height");

    expect(maxHeight).toBe("calc((100dvh - var(--dialog-top, 0px) - var(--dialog-keyboard, 0px)) * 0.9)");
  });

  it("iOS：手機上滿版的大面板（捷運路網圖）撐滿鍵盤上面看得到的部分，不會被蓋掉一半", () => {
    expect(valueOf(onPhone(".dialog-full"), "height")).toBe("calc(100dvh - var(--dialog-top, 0px) - var(--dialog-keyboard, 0px))");
  });
});
