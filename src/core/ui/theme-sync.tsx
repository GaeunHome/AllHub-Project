"use client";

import { useLayoutEffect } from "react";
import { createLocalPref } from "./local-pref";
import { THEME_KEY, applyTheme, applyThemeColor, parseThemePref, type ThemePref } from "./theme";

const themePref = createLocalPref<ThemePref>({ key: THEME_KEY, defaultValue: "system", parse: parseThemePref });

/** 頁面的配色與手機網址列的顏色一起換 */
function applyAll(pref: ThemePref) {
  applyTheme(document.documentElement, pref);
  applyThemeColor(document, pref);
}

/** 人像選單用 選了就存起來並立刻套用 其他分頁由 ThemeSync 跟上 */
export function useThemePref(): [ThemePref, (pref: ThemePref) => void] {
  const save = (pref: ThemePref) => {
    themePref.save(pref);
    applyAll(pref);
  };
  return [themePref.useValue(), save];
}

/**
 * 放在根 layout 開發模式的 StrictMode 重新掛載會清掉 data-theme
 * 這裡在繪製前補回 也跟著其他分頁的切換
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    const apply = () => applyAll(themePref.read());
    apply();
    return themePref.subscribe(apply);
  }, []);
  return null;
}
