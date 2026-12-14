import Image from "next/image";
import type { ReactNode } from "react";
import { Icon } from "@/core/ui/icon";
import type { GameTag } from "../../lib/game-icons";

/** 區段標題 左邊是斜的黃黑條紋 */
export function ZzzTitle({ id, children, actions }: { id?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="zzz-title">
        {children}
      </h2>
      {actions}
    </div>
  );
}

/** 遊戲的屬性與職業小圖示 內建的靜態檔 跟星穹鐵道的一樣直接畫 沒有圖示就不畫 */
export function GameIcon({ tag, size = 20, className }: { tag: GameTag; size?: number; className?: string }) {
  if (!tag.icon) return null;
  return <Image src={tag.icon} alt={tag.name ?? ""} width={size} height={size} unoptimized className={className} />;
}

/**
 * 屬性 認得的畫圖示 認不得的退回文字
 * decorative 時旁邊已經寫了名稱 報讀器不再念一次
 */
export function ElementBadge({ tag, size = 16, decorative = false }: { tag: GameTag; size?: number; decorative?: boolean }) {
  if (tag.icon) return <Image src={tag.icon} alt={decorative ? "" : (tag.name ?? "")} width={size} height={size} unoptimized />;
  return <span title={tag.name ?? "認不得的屬性"}>{tag.name ? Array.from(tag.name)[0] : "?"}</span>;
}

/** 數值的圖示是單色的 用 CSS mask 跟著字色 */
export function StatIcon({ icon }: { icon: string | null }) {
  if (!icon) return null;
  return <Icon src={icon as `/${string}.svg`} className="size-4 shrink-0" />;
}

/** 讀不到的數字一律寫一條線 */
export const orDash = (value: number | string | null | undefined) => (value === null || value === undefined ? "—" : String(value));
