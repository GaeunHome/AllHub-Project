import { Suspense, type ReactNode } from "react";
import type { ModuleInfo } from "@/core/module";
import { CardErrorBoundary } from "@/core/ui/card-error-boundary";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { PageTheme } from "@/core/ui/page-theme";
import { Scene } from "@/core/ui/scene";
import { SavingsNav, type SavingsSection } from "./savings-nav";

/** 台北黃昏的照片 來源與授權在 public/images/finance/LICENSE.md */
export const BANNER_PHOTO = "/images/finance/taipei-dusk.webp";

type SavingsPageFrameProps = {
  info: ModuleInfo;
  current: SavingsSection;
  /** 橫幅右邊的按鈕 例如記一筆 手機上排到下面 */
  actions?: ReactNode;
  /** 標題旁邊的小字 總覽寫現在的年月 */
  eyebrow?: ReactNode;
  /** 橫幅裡標題下面的大數字 總覽放總資產 投資放總市值 */
  hero?: ReactNode;
  children: ReactNode;
};

/**
 * 使用者選的黑卡私人銀行 六頁共用同一張照片橫幅與分頁列
 * 整頁的外框一直都在 按鈕或那一列不見而附近沒有外框時焦點落在這裡
 */
export function SavingsPageFrame({ info, current, actions, eyebrow, hero, children }: SavingsPageFrameProps) {
  return (
    <PageTheme accent={info.accent} className="theme-savings">
      <div {...FOCUS_FRAME} className="page-stack">
        {/* 分頁列跟橫幅是一組 距離比區塊之間近 */}
        <div className="stack">
          <Scene src={BANNER_PHOTO} eager className="fin-banner">
            <div className="flex min-w-0 flex-col gap-4">
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span aria-hidden="true" className="fin-banner-rule" />
                <h1 className="fin-banner-title text-white">{info.name}</h1>
                {eyebrow}
              </header>
              {hero}
            </div>
            {actions && <div className="fin-banner-actions">{actions}</div>}
          </Scene>
          <SavingsNav current={current} />
        </div>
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
