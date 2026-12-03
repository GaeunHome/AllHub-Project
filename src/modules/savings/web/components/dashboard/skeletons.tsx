import type { ReactNode } from "react";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { ACCOUNT_TILES, BANNER_ACTIONS, BANNER_FACTS, BANNER_HERO, KEY_FIGURES, OVERVIEW_CHARTS, OVERVIEW_COLUMNS, OVERVIEW_TODO } from "./layout";

// 骨架跟內容用同一份排版常數 串流進來時才不會跳
// 整頁骨架拼起來時只有最外層報載入中 live region 不巢狀

/** label 是 null 時是整頁骨架裡的一塊 不另外報讀 */
function Frame({ label, className, children }: { label: string | null; className?: string; children: ReactNode }) {
  return label === null ? (
    <div className={className}>{children}</div>
  ) : (
    <LoadingState label={label} className={className}>
      {children}
    </LoadingState>
  );
}

type SkeletonProps = { label?: string | null };

const Header = () => (
  <div className="flex min-h-9 items-center justify-between gap-3">
    <Skeleton className="h-7 w-28" />
    <Skeleton className="h-5 w-16" />
  </div>
);

/** 跟 FactList 一樣高 每個寬度一列 */
export function FactsSkeleton({ widths, className = "" }: { widths: string[]; className?: string }) {
  return (
    <div className={`flex flex-col divide-y divide-line ${className}`.trim()}>
      {widths.map((width, i) => (
        <div key={i} className="flex min-h-11 items-center justify-between gap-4 py-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className={`h-5 ${width}`} />
        </div>
      ))}
    </div>
  );
}

/** 照片上的骨架 標著 fin-hero 橫幅一開始就是有大數字的高度 */
export function HeroSkeleton({ label = "載入總資產…" }: SkeletonProps) {
  return (
    <Frame label={label} className={BANNER_HERO}>
      <div className="flex min-w-0 flex-col gap-2">
        <Skeleton className="h-5 w-14" />
        <Skeleton className="h-10 w-64 max-w-full sm:h-15" />
      </div>
      <div className={BANNER_FACTS}>
        {["w-36", "w-40", "w-36"].map((width, i) => (
          <Skeleton key={i} className={`h-10 rounded-xl ${width}`} />
        ))}
      </div>
    </Frame>
  );
}

export function QuickActionsSkeleton({ label = "載入常用的動作…" }: SkeletonProps) {
  return (
    <Frame label={label} className={`${BANNER_ACTIONS} lg:w-48`}>
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-11 rounded-lg" />
      ))}
    </Frame>
  );
}

export function KeyFiguresSkeleton({ label = "載入本月重點…" }: SkeletonProps) {
  return (
    <Frame label={label} className={KEY_FIGURES}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card flex flex-col gap-2.5">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-7 w-28 max-w-full sm:h-8" />
        </div>
      ))}
    </Frame>
  );
}

export function ChecklistSkeleton({ label = "載入這個月要做的事…" }: SkeletonProps) {
  return (
    <Frame label={label} className="card stack min-w-0">
      <Header />
      <div className="flex flex-col">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <Skeleton className="size-7 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className={`h-4 ${i % 2 === 0 ? "w-32" : "w-24"}`} />
              <Skeleton className="h-3.5 w-40 max-w-full" />
            </div>
            <Skeleton className="h-4 w-20 shrink-0" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function CategorySkeleton({ label = "載入本月分類支出…" }: SkeletonProps) {
  return (
    <Frame label={label} className="card stack min-w-0">
      <Header />
      <div className="flex flex-col">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4 py-3">
            <Skeleton className="h-4 w-20 shrink-0" />
            <Skeleton className="h-2 flex-1 rounded-full" />
            <Skeleton className="h-4 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function AccountsSkeleton({ label = "載入帳戶…" }: SkeletonProps) {
  return (
    <Frame label={label} className="card stack min-w-0">
      <Header />
      <div className={ACCOUNT_TILES}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
    </Frame>
  );
}

export function TrendSkeleton({ label = "載入每月收支…" }: SkeletonProps) {
  return (
    <Frame label={label} className="card stack min-w-0">
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-60 rounded-xl" />
      <Skeleton className="h-5 w-24" />
    </Frame>
  );
}

/** 整頁第一次載入還不知道有沒有帳戶 先照總覽的樣子排 */
export function OverviewSkeleton() {
  return (
    <LoadingState label="載入總覽…" className="page-stack">
      <KeyFiguresSkeleton label={null} />
      <div className={OVERVIEW_COLUMNS}>
        <div className={OVERVIEW_TODO}>
          <ChecklistSkeleton label={null} />
          <AccountsSkeleton label={null} />
        </div>
        <div className={OVERVIEW_CHARTS}>
          <TrendSkeleton label={null} />
          <CategorySkeleton label={null} />
        </div>
      </div>
    </LoadingState>
  );
}
