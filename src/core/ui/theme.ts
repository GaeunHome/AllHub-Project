import type { UiIconName } from "./icon";
import { scriptValue } from "./inline-script";

export type ThemePref = "light" | "dark" | "system";

/** 每台裝置各自的設定存在瀏覽器 createLocalPref 與 head 裡的同步腳本讀同一個 key */
export const THEME_KEY = "allhub:theme";

export const THEME_OPTIONS: readonly { id: ThemePref; label: string; icon: UiIconName }[] = [
  { id: "light", label: "淺色", icon: "sun" },
  { id: "dark", label: "深色", icon: "moon" },
  { id: "system", label: "跟隨系統", icon: "monitor" },
];

export function parseThemePref(stored: string): ThemePref | undefined {
  return THEME_OPTIONS.find((option) => option.id === stored)?.id;
}

type ThemeRoot = { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };

/**
 * 跟隨系統時拿掉 data-theme 交給 CSS
 * 系統切換時才不必再跑 JavaScript
 */
export function applyTheme(root: ThemeRoot, pref: ThemePref): void {
  if (pref === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", pref);
}

/** 手機網址列的顏色 跟 globals.css 的 --bg-base 一樣 */
export const THEME_COLORS = { light: "#f6f7f9", dark: "#0f1012" } as const;

/** 站內選了外觀時加的 theme-color 跟隨系統時拿掉 交回 Next 依系統深淺色輸出的兩個 */
const THEME_COLOR_ID = "allhub-theme-color";

/**
 * 放在 head 最前面 瀏覽器用第一個對得上的 theme-color
 * Next 輸出的是 React 管的 不去改它 hydration 才不會對不上
 */
export function applyThemeColor(doc: Document, pref: ThemePref): void {
  const current = doc.getElementById(THEME_COLOR_ID);
  if (pref === "system") {
    current?.remove();
    return;
  }
  const meta = current ?? Object.assign(doc.createElement("meta"), { id: THEME_COLOR_ID, name: "theme-color" });
  meta.setAttribute("content", THEME_COLORS[pref]);
  doc.head.prepend(meta);
}

// React 接手前就要套用 所以是放在 head 的同步腳本 只認得淺色與深色 其他值當成跟隨系統
// 網址列的顏色跟 applyThemeColor 一樣加在 head 最前面
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem(${scriptValue(THEME_KEY)});if(t==="light"||t==="dark"){var d=document;d.documentElement.setAttribute("data-theme",t);var m=d.createElement("meta");m.id=${scriptValue(THEME_COLOR_ID)};m.name="theme-color";m.setAttribute("content",${scriptValue(THEME_COLORS)}[t]);d.head.prepend(m)}}catch(e){}})()`;
