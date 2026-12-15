import Image from "next/image";
import type { ModuleInfo } from "@/core/module";
import { PageHeader } from "@/core/ui/page-header";

/**
 * 官方標誌就是標題 alt 當 h1 的文字 跟星穹鐵道一樣不再重複寫名稱
 * 圖是 HoYoPlay 啟動器的繁中標誌 裁到只剩黑底的那一塊
 */
export function ZzzBanner({ info }: { info: ModuleInfo }) {
  return (
    <PageHeader
      title={<Image src="/images/zzz-logo.png" alt={info.name} width={223} height={80} unoptimized loading="eager" className="zzz-logo" />}
    />
  );
}
