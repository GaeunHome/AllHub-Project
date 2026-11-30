import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 給讀樣式的測試用 Tailwind 編譯時把 @import 的檔換成內容 這裡照做
const SRC = fileURLToPath(new URL("..", import.meta.url));
const GLOBALS = path.join(SRC, "app/globals.css");
const importsIn = () => /^([ \t]*)@import\s+"(\.{1,2}\/[^"]+\.css)";[ \t]*$/gm;

/** globals.css 引入的 CSS 檔 相對 src 的路徑 照引入的順序 */
export function stylesheetImports(file = GLOBALS): string[] {
  return [...fs.readFileSync(file, "utf8").matchAll(importsIn())].map((m) => path.relative(SRC, path.join(path.dirname(file), m[2])).split(path.sep).join("/"));
}

/** globals.css 加上它引入的檔 縮排跟著 @import 那一行 跟寫在同一個檔案時一樣 */
export function readStylesheet(file = GLOBALS): string {
  return fs
    .readFileSync(file, "utf8")
    .replace(importsIn(), (_line, indent: string, spec: string) =>
      readStylesheet(path.join(path.dirname(file), spec))
        .replace(/\n$/, "")
        .replace(/^(?=.)/gm, indent),
    );
}

export type StylesheetRule = { selectors: string[]; body: string; at: string[] };

/** 依括號切開選擇器清單 :is() 裡的逗號不算 */
function splitSelectors(head: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const char of head) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
}

/**
 * 每條一般規則的選擇器與宣告 at 是包住它的 @layer @media 這類 由外往內
 * 註解先拿掉 字串裡沒有大括號與分號 所以照字元切就好
 */
export function stylesheetRules(css = readStylesheet()): StylesheetRule[] {
  const rules: StylesheetRule[] = [];
  const heads: string[] = [];
  const bodies = [""];
  let text = "";
  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
    if (char === "{") {
      heads.push(text.trim().replace(/\s+/g, " "));
      bodies.push("");
      text = "";
    } else if (char === "}") {
      const head = heads.pop() ?? "";
      const body = `${bodies.pop() ?? ""}${text}`;
      text = "";
      if (!head.startsWith("@")) rules.push({ selectors: splitSelectors(head), body, at: heads.filter((outer) => outer.startsWith("@")) });
    } else if (char === ";") {
      bodies[bodies.length - 1] += `${text};`;
      text = "";
    } else text += char;
  }
  return rules;
}

/** 宣告裡某個屬性最後一次的值 沒有是空字串 */
export function declarationOf(body: string, property: string): string {
  const values = [...body.matchAll(new RegExp(`(?:^|[;\\s{])${property}\\s*:\\s*([^;]+);`, "g"))];
  return values.at(-1)?.[1].trim() ?? "";
}
