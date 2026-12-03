"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { FOCUS_FRAME } from "../ui/focus-frame";
import { SIDE_BY_SIDE, takeOpenedFromList } from "./user-table";

/**
 * 換一個人時整個重新掛上 從表格點進來時焦點移進面板
 * 窄螢幕的面板自己佔一頁 從最上面開始看
 */
export function UserPanelFrame({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!takeOpenedFromList()) return;
    // 點在表格的格子上時焦點會落在外面的使用者區塊 也算從清單來的
    const active = document.activeElement;
    const table = document.querySelector("[data-user-table]");
    const fromList = !active || active === document.body || (table !== null && (table.contains(active) || active.contains(table)));
    if (!fromList) return;
    if (!window.matchMedia(SIDE_BY_SIDE).matches) window.scrollTo({ top: 0 });
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    // 刪掉這個人後面板不見 焦點交給外面的使用者區塊
    <aside ref={ref} aria-label={label} data-user-panel {...FOCUS_FRAME} className={className}>
      {children}
    </aside>
  );
}
