"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { flushPending, readPending, usePendingCount } from "../pending-answers";

/**
 * 上次沒送出去的作答 打開模組時再送一次 送成功就重讀數字
 * 還有沒存檔的才出現 不另外跳提示
 */
export function PendingChip({ userId }: { userId: string }) {
  const router = useRouter();
  const count = usePendingCount(userId);

  useEffect(() => {
    if (readPending(userId).length === 0) return;
    void flushPending(userId).then((outcome) => {
      if (outcome.ok && outcome.saved > 0) router.refresh();
    });
  }, [userId, router]);

  if (count === 0) return null;
  return (
    <span role="status" className="chip chip-warning tabular-nums">
      {count} 題待存檔
    </span>
  );
}
