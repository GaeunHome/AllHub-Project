import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readStylesheet } from "@/dev/stylesheet";
import { stripTags, withoutScripts } from "@/dev/test-helpers";

// 沒網路時 Service Worker 回這一張 讀不到 Next 的 CSS 也讀不到要登入的 public/images
const html = readFileSync(new URL("../../../../public/offline.html", import.meta.url), "utf8");
const icon = readFileSync(new URL("../../../../public/icons/app/192.png", import.meta.url));
const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
const textOf = (markup: string) => stripTags(markup, " ").replace(/\s+/g, " ").trim();

/** 一段 CSS 裡的 --變數: 值 */
const tokensIn = (css: string) => new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
/** 大括號配對 取出某個開頭之後的那一整塊 */
function blockAfter(css: string, opening: RegExp): string {
  const start = opening.exec(css);
  if (!start) return "";
  let depth = 0;
  for (let i = start.index + start[0].length - 1; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start.index + start[0].length, i);
  }
  return "";
}

describe("離線頁（public/offline.html）", () => {
  it("沒有網路也顯示得出來：不引用外部、Next 的檔或要登入的資源（樣式寫在檔案裡，圖示直接內嵌）", () => {
    const references = [...html.matchAll(/\b(?:src|href)\s*=\s*"([^"]*)"|url\(\s*['"]?([^'")]+)/g)].map((m) => m[1] ?? m[2]);

    expect(references.filter((ref) => !ref.startsWith("data:"))).toEqual([]);
    expect(html).not.toMatch(/<link\b|<script\b[^>]*\bsrc=|@import|\/_next\/|\/images\/|\/illustrations\/|\/api\//);
  });

  it("站長選的內容：AllHub 圖示、「目前沒有網路連線」、一行說明「連上網路後重新整理」與「重新整理」按鈕", () => {
    const body = /<body[^>]*>([\s\S]*?)<\/body>/.exec(html)?.[1] ?? "";
    const button = /<button\b[^>]*>([\s\S]*?)<\/button>/.exec(body);

    expect(textOf(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body)?.[1] ?? "")).toBe("目前沒有網路連線");
    expect(textOf(withoutScripts(body))).toBe("目前沒有網路連線 連上網路後重新整理 重新整理");
    expect(textOf(button?.[1] ?? "")).toBe("重新整理");
    expect(button?.[0]).toContain('type="button"');
  });

  it("圖示是 public/icons/app/192.png 原封不動內嵌：換了圖示這裡也要跟著換", () => {
    const embedded = /src="data:image\/png;base64,([^"]+)"/.exec(html)?.[1];

    expect(embedded).toBe(icon.toString("base64"));
  });

  it("顏色照 globals.css 的 token 抄過來，淺色與深色都一樣：網站換色時離線頁不會變成另一個樣子", () => {
    const globals = readStylesheet().replace(/\/\*[\s\S]*?\*\//g, "");
    const siteLight = tokensIn(blockAfter(globals, /:root \{/).replace(/@variant dark \{[\s\S]*$/, ""));
    const siteDark = tokensIn(blockAfter(globals, /:root \{\s*@variant dark \{/));
    const pageLight = tokensIn(blockAfter(style, /:root \{/));
    const pageDark = tokensIn(blockAfter(blockAfter(style, /@media \(prefers-color-scheme: dark\) \{/), /:root \{/));

    expect(pageLight.size).toBeGreaterThan(5);
    expect([...pageLight].filter(([name, value]) => siteLight.get(name) !== value)).toEqual([]);
    expect([...pageDark].filter(([name, value]) => siteDark.get(name) !== value)).toEqual([]);
    expect([...pageDark.keys()].sort()).toEqual([...pageLight.keys()].filter((name) => siteDark.has(name)).sort());
  });

  // 登入頁在 v1.5.0 改成照片 柔光只留在這裡 沒有網站的樣式可以比對 改成比對還在的 token
  it("背景是站長在 v1.4.0 選的三團慢慢飄的柔光：顏色用上面比對過的 token，動畫只動 transform，減少動態時停住", () => {
    const pageLight = tokensIn(blockAfter(style, /:root \{/));
    const colorOf = (blob: string) => /background:\s*var\((--[\w-]+)\)\s*;/.exec(blockAfter(style, new RegExp(`\\.auth-glow-${blob} \\{`)))?.[1];
    const drift = blockAfter(style, /@keyframes auth-drift \{/);
    const calm = blockAfter(style, /@media \(prefers-reduced-motion: no-preference\) \{/);

    expect(html.match(/class="auth-glow-blob\b/g)).toHaveLength(3);
    for (const blob of ["a", "b", "c"]) {
      const token = colorOf(blob);
      expect(token, blob).toMatch(/^--accent-/);
      expect(pageLight.has(token ?? ""), blob).toBe(true);
    }
    expect(drift).toMatch(/transform\s*:/);
    expect([...drift.matchAll(/([\w-]+)\s*:/g)].map(([, property]) => property).filter((property) => property !== "transform")).toEqual([]);
    expect(calm).toMatch(/animation\s*:\s*auth-drift\b/);
    expect(style.replace(calm, "")).not.toMatch(/animation\s*:/);
  });

  it("繁體中文、手機的寬度、不讓搜尋引擎收錄（跟網站其他頁一樣）", () => {
    expect(html).toMatch(/<html lang="zh-Hant">/);
    expect(html).toMatch(/<meta name="viewport" content="width=device-width, initial-scale=1[^"]*">/);
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow">/);
  });
});
