import { describe, expect, it, vi } from "vitest";
import { readStylesheet } from "@/dev/stylesheet";
import { THEME_COLORS, THEME_INIT_SCRIPT, THEME_KEY, THEME_OPTIONS, applyTheme, applyThemeColor, parseThemePref, type ThemePref } from "../theme";

/** 只記錄 data-theme 的假 <html> */
function fakeRoot(initial?: string) {
  const attributes = new Map<string, string>(initial ? [["data-theme", initial]] : []);
  return {
    attributes,
    setAttribute: vi.fn((name: string, value: string) => void attributes.set(name, value)),
    removeAttribute: vi.fn((name: string) => void attributes.delete(name)),
  };
}

type FakeMeta = { id: string; name: string; content: string; setAttribute: (name: string, value: string) => void; remove: () => void };

/** 只有 theme-color 的假 <head> 照順序放 meta 瀏覽器用第一個對得上的 */
function fakeDocument() {
  const head: FakeMeta[] = [
    { id: "", name: "theme-color", content: "#light-from-next", setAttribute() {}, remove() {} },
    { id: "", name: "theme-color", content: "#dark-from-next", setAttribute() {}, remove() {} },
  ];
  const createElement = (tag: string): FakeMeta => {
    expect(tag).toBe("meta");
    const meta: FakeMeta = {
      id: "",
      name: "",
      content: "",
      setAttribute: (name, value) => void Object.assign(meta, { [name]: value }),
      remove: () => void head.splice(head.indexOf(meta), 1),
    };
    return meta;
  };
  const doc = {
    documentElement: fakeRoot(),
    head: {
      prepend: (meta: FakeMeta) => {
        if (head.includes(meta)) head.splice(head.indexOf(meta), 1);
        head.unshift(meta);
      },
    },
    createElement,
    getElementById: (id: string) => head.find((meta) => meta.id === id) ?? null,
  };
  /** 網址列實際用的顏色 第一個 theme-color */
  const shown = () => head.find((meta) => meta.name === "theme-color")?.content;
  return { doc, head, shown };
}

/** 在假的 localStorage 與 document 上執行 <head> 裡的同步腳本 */
function runInitScript(getItem: (key: string) => string | null, page = fakeDocument()) {
  new Function("localStorage", "document", THEME_INIT_SCRIPT)({ getItem }, page.doc);
  return page.doc.documentElement.attributes.get("data-theme");
}

describe("parseThemePref：存在瀏覽器的主題偏好", () => {
  it.each(["light", "dark", "system"])("%s_認得", (value) => {
    expect(parseThemePref(value)).toBe(value);
  });

  it.each(["", "Dark", "auto", "on"])("%j_認不得_回 undefined（改用預設的跟隨系統）", (value) => {
    expect(parseThemePref(value)).toBeUndefined();
  });

  it("選單的三個選項：淺色、深色、跟隨系統", () => {
    expect(THEME_OPTIONS.map((option) => [option.id, option.label])).toEqual([
      ["light", "淺色"],
      ["dark", "深色"],
      ["system", "跟隨系統"],
    ]);
  });
});

describe("applyTheme：套用到 <html data-theme>", () => {
  it.each(["light", "dark"] as const)("%s_寫進 data-theme", (pref) => {
    const root = fakeRoot();

    applyTheme(root, pref);

    expect(root.attributes.get("data-theme")).toBe(pref);
  });

  it("跟隨系統_拿掉 data-theme，交給 CSS 的 prefers-color-scheme", () => {
    const root = fakeRoot("dark");

    applyTheme(root, "system");

    expect(root.attributes.has("data-theme")).toBe(false);
    expect(root.setAttribute).not.toHaveBeenCalled();
  });
});

describe("THEME_INIT_SCRIPT：第一次繪製前套用存著的主題", () => {
  it("讀同一個 localStorage key", () => {
    const getItem = vi.fn(() => null);

    runInitScript(getItem);

    expect(getItem).toHaveBeenCalledWith(THEME_KEY);
  });

  it.each(["light", "dark"])("存著 %s_設上 data-theme", (stored) => {
    expect(runInitScript(() => stored)).toBe(stored);
  });

  it.each([
    ["跟隨系統", "system"],
    ["還沒存過", null],
    ["認不得的值", "<script>"],
  ])("%s_不設 data-theme", (_name, stored) => {
    expect(runInitScript(() => stored)).toBeUndefined();
  });

  it("localStorage 不能用（隱私模式）_不丟例外，維持跟隨系統", () => {
    expect(
      runInitScript(() => {
        throw new Error("SecurityError");
      }),
    ).toBeUndefined();
  });

  it.each(["light", "dark"] as const)("存著 %s_第一次繪製前網址列也換成那個外觀的頁面底色（不看系統的深淺色）", (stored) => {
    const page = fakeDocument();

    runInitScript(() => stored, page);

    expect(page.shown()).toBe(THEME_COLORS[stored]);
  });

  it("跟隨系統_網址列照 Next 依系統深淺色輸出的 theme-color", () => {
    const page = fakeDocument();

    runInitScript(() => "system", page);

    expect(page.shown()).toBe("#light-from-next");
    expect(page.head).toHaveLength(2);
  });
});

describe("applyThemeColor：切換外觀時網址列跟著換", () => {
  const apply = (page: ReturnType<typeof fakeDocument>, pref: ThemePref) => applyThemeColor(page.doc as unknown as Document, pref);

  it("站內選深色、系統是淺色_網址列是深色，不會頂著一條淺色", () => {
    const page = fakeDocument();

    apply(page, "dark");

    expect(page.shown()).toBe(THEME_COLORS.dark);
  });

  it("深色換淺色_沿用同一個 meta，不會越加越多", () => {
    const page = fakeDocument();

    apply(page, "dark");
    apply(page, "light");

    expect(page.shown()).toBe(THEME_COLORS.light);
    expect(page.head).toHaveLength(3);
  });

  it("同步腳本已經放了深色、之後改成跟隨系統_拿掉，交回 Next 依系統深淺色輸出的", () => {
    const page = fakeDocument();
    runInitScript(() => "dark", page);

    apply(page, "system");

    expect(page.shown()).toBe("#light-from-next");
    expect(page.head).toHaveLength(2);
  });
});

describe("globals.css 的 dark variant", () => {
  // 模組引入的樣式也要照這個規則
  const css = readStylesheet();
  const variant = /@custom-variant dark \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";

  it("有 data-theme 時以它為準，沒有時跟隨系統", () => {
    expect(variant).toContain('[data-theme="dark"]');
    expect(variant).toContain("@media (prefers-color-scheme: dark)");
    expect(variant).toContain(':not([data-theme="light"], [data-theme="light"] *)');
  });

  it("深色的色值只寫在 dark variant 裡，不再直接用 prefers-color-scheme 換", () => {
    const outsideVariant = css.replace(variant, "");
    expect(outsideVariant).not.toContain("@media (prefers-color-scheme: dark)");
  });
});
