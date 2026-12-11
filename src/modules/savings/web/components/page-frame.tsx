import { Suspense, type ReactNode } from "react";
import type { ModuleInfo } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { SavingsNav, type SavingsSection } from "./savings-nav";

type SavingsPageFrameProps = {
  info: ModuleInfo;
  current: SavingsSection;
  /** 標題列右邊的按鈕 例如記一筆 */
  actions?: ReactNode;
  /** 標題旁邊的小字 總覽寫今天的日期 */
  eyebrow?: ReactNode;
  /** 標題列下面的報價列 總覽放總資產 投資放總市值 */
  hero?: ReactNode;
  children: ReactNode;
};

/**
 * 站長選的盤後看盤風格 六頁共用標題列與分頁 下面是報價列與面板
 * 整頁的外框一直都在 按鈕或那一列不見而附近沒有外框時焦點落在這裡
 */
export function SavingsPageFrame({ info, current, actions, eyebrow, hero, children }: SavingsPageFrameProps) {
  return (
    <PageTheme accent={info.accent} className="theme-savings">
      <div {...FOCUS_FRAME} className="flex flex-col gap-4">
        <header className="fin-head">
          <div className="fin-title">
            <h1>{info.name}</h1>
            {eyebrow}
          </div>
          {/* 寬螢幕分頁跟標題同一列 窄的時候換到動作下面 */}
          <div className="order-last w-full min-w-0 lg:order-none lg:w-auto">
            <SavingsNav current={current} />
          </div>
          {actions && <div className="fin-head-actions">{actions}</div>}
        </header>
        {hero}
        {children}
      </div>
    </PageTheme>
  );
}

/** 慢或讀不到只影響那一區 不會讓整頁變成錯誤畫面 */
export function StreamSection({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return (
    <CardErrorBoundary>
      <Suspense fallback={fallback}>{children}</Suspense>
    </CardErrorBoundary>
  );
}
