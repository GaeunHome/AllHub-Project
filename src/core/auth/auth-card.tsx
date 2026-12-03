import Image from "next/image";
import type { ReactNode } from "react";
import { Icon } from "../ui/icon";
import { DiscardHiddenPages } from "./discard-hidden-pages";

/** 卡片裡的提示 例如還沒有帳號 帳號已刪除 邀請連結的狀態 */
export function AuthNotice({ icon, children }: { icon: "info" | "circle-alert" | "circle-check"; children: ReactNode }) {
  return (
    <p role="status" className="notice">
      <Icon name={icon} />
      <span>{children}</span>
    </p>
  );
}

type AuthCardProps = { title: string; subtitle?: ReactNode; footer?: ReactNode; children: ReactNode };

/** 登入 註冊與重設密碼共用的版型 左邊照片右邊表單 三段之間用 gap-6 比欄位之間的 gap-4 大一級 */
export function AuthCard({ title, subtitle, footer, children }: AuthCardProps) {
  return (
    <main className="auth-layout">
      <DiscardHiddenPages />
      <AuthPhoto />
      <div className="auth-pane">
        <div className="card auth-panel">
          <header className="flex flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight text-ink">{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </header>
          {children}
          {footer && <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-5 leading-relaxed font-medium text-ink">{footer}</footer>}
        </div>
        {/* 手機與平板的照片是橫幅 放不下署名 改寫在表單下面 寬螢幕只留照片上那一行 */}
        <PhotoCredits className="w-full max-w-100 text-center text-xs text-ink-soft lg:hidden" />
      </div>
    </main>
  );
}

// 來源與授權寫在 public/auth-photos/LICENSE.md 這個資料夾不用登入就讀得到
const PHOTOS = [
  { id: "dusk", shown: "dark:hidden", position: "object-[50%_40%]", credit: "Ken Marshall（CC BY 4.0）" },
  { id: "night", shown: "hidden dark:block", position: "object-[50%_35%]", credit: "Ken Marshall（CC BY 2.0）" },
] as const;

/**
 * 外觀看 html 的 data-theme 伺服器不知道是哪一張 四張都放進頁面 照 Next 文件用預設的延遲載入
 * 藏起來的不會下載 看得到的那張用 fetchPriority 提早 preload 或 eager 會連藏起來的也下載
 */
function AuthPhoto() {
  return (
    <div className="auth-photo">
      {PHOTOS.map((photo) => (
        <div key={photo.id} className={`auth-photo-layer ${photo.shown}`}>
          <Image src={`/auth-photos/taipei-${photo.id}-phone.webp`} alt="" fill unoptimized fetchPriority="high" sizes="100vw" className={`object-cover sm:hidden ${photo.position}`} />
          <Image src={`/auth-photos/taipei-${photo.id}-wide.webp`} alt="" fill unoptimized fetchPriority="high" sizes="(width >= 64rem) 54vw, 100vw" className={`object-cover max-sm:hidden ${photo.position}`} />
        </div>
      ))}
      <span aria-hidden className="auth-photo-scrim" />
      <p className="flex items-center gap-3 text-2xl font-extrabold tracking-tight">
        <span className="logo-mark size-11">
          <Icon name="flower-2" className="size-6" />
        </span>
        AllHub
      </p>
      <div className="flex flex-col gap-2 lg:gap-3">
        <p className="text-2xl leading-tight font-bold lg:text-4xl">
          常用的小工具，
          <br />
          放在同一個地方
        </p>
        <p className="text-[0.9375rem] leading-relaxed lg:text-lg">
          追蹤直播與影片、記帳理財、查班次與天氣，
          <br />
          也能排旅遊行程、倒數重要的日子。
        </p>
      </div>
      <PhotoCredits className="hidden text-sm lg:block" />
    </div>
  );
}

/** 攝影者與授權 照片上與表單下共用 跟著照片換 */
function PhotoCredits({ className }: { className: string }) {
  return (
    <div className={className}>
      {PHOTOS.map((photo) => (
        <p key={photo.id} className={photo.shown}>
          攝影：{photo.credit}
        </p>
      ))}
    </div>
  );
}
