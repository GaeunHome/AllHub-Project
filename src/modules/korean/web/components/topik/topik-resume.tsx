"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useClientValue } from "@/core/ui/client-value";
import { formatClock, remainingMs } from "../../../lib/topik-rules";
import { parseMockSession, rawMockSession } from "../../topik-session";

/** 這台裝置上還沒交卷的模擬考 伺服器算繪時沒有 */
export function TopikResume({ userId }: { userId: string }) {
  const raw = useClientValue(() => rawMockSession(userId), null);
  const session = useMemo(() => parseMockSession(raw), [raw]);
  if (!session) return null;
  return (
    <p className="notice flex flex-wrap items-center justify-between gap-2">
      <span>
        還有一份沒交卷的「{session.title}」，剩 {formatClock(remainingMs(session.clock, 0))}
      </span>
      <Link href={session.href} className="btn-secondary btn-sm">
        繼續作答
      </Link>
    </p>
  );
}
