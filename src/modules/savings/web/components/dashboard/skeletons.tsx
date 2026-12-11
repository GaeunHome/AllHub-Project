import type { ReactNode } from "react";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { HEAD_ACTIONS, OVERVIEW_CHARTS, OVERVIEW_COLUMNS, OVERVIEW_HOLDINGS, OVERVIEW_TODO } from "./layout";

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

/** 報價列的骨架 格子跟內容一樣排 串流進來時不會跳 */
export function HeroSkeleton({ label = "載入總資產…", cells = 4 }: SkeletonProps & { cells?: number }) {
  return (
    <Frame label={label} className="fin-quotes">
      <div className="fin-quote fin-quote-lead gap-2">
        <Skeleton className="h-4 w-14" />
        <Skeleton className="h-9 w-56 max-w-full" />
      </div>
      {Array.from({ length: cells }, (_, i) => (
        <div key={i} className="fin-quote gap-2">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-6 w-28 max-w-full" />
        </div>
      ))}
    </Frame>
  );
}

/** 每月固定頁的一排四格 每格一樣寬 */
export function FiguresSkeleton({ label = "載入每月固定的合計…" }: SkeletonProps) {
  return (
    <Frame label={label} className="fin-quotes fin-quotes-even">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="fin-quote gap-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-6 w-24 max-w-full" />
        </div>
      ))}
    </Frame>
  );
}

export function QuickActionsSkeleton({ label = "載入常用的動作…" }: SkeletonProps) {
  return (
    <Frame label={label} className={HEAD_ACTIONS}>
      {["sm:w-28", "sm:w-20", "sm:w-20"].map((width, i) => (
        <Skeleton key={i} className={`h-11 rounded-md ${width}`} />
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
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-24" />
        </div>
      ))}
    </Frame>
  );
}

export function HoldingsSkeleton({ label = "載入持股…" }: SkeletonProps) {
  return (
    <Frame label={label} className="card stack min-w-0">
      <Header />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="ml-auto h-5 w-20" />
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </Frame>
  );
}

export function TrendSkeleton({ label = "載入每月收支…" }: SkeletonProps) {
  return (
    <Frame label={label} className="card stack min-w-0">
      <Skeleton className="h-7 w-24" />
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-60 rounded" />
      <Skeleton className="h-5 w-24" />
    </Frame>
  );
}

/** 整頁第一次載入還不知道有沒有帳戶 先照總覽的樣子排 */
export function OverviewSkeleton() {
  return (
    <LoadingState label="載入總覽…" className={OVERVIEW_COLUMNS}>
      <div className={OVERVIEW_TODO}>
        <ChecklistSkeleton label={null} />
        <AccountsSkeleton label={null} />
      </div>
      <div className={OVERVIEW_HOLDINGS}>
        <HoldingsSkeleton label={null} />
      </div>
      <div className={OVERVIEW_CHARTS}>
        <TrendSkeleton label={null} />
        <CategorySkeleton label={null} />
      </div>
    </LoadingState>
  );
}
