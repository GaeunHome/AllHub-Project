"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useClientValue } from "@/core/ui/client-value";
import { formatClock, remainingMs } from "../../../lib/topik-rules";
import { countCells } from "../../../lib/writing-rules";
import { latestDraft, parseDrafts, parseWritingMock, rawDrafts, rawWritingMock, writingMockHref } from "../../writing-drafts";

/** 首頁的沒寫完的那一題 要知道是哪一型的第幾題 */
export type ResumeTarget = { prompt: string; label: string; no: number; total: number; href: string };

/** 這台裝置上沒交卷的模擬寫作與最後寫的那一題 伺服器算繪時不畫 */
export function WritingResume({ userId, targets }: { userId: string; targets: ResumeTarget[] }) {
  const rawDraft = useClientValue(() => rawDrafts(userId), null);
  const rawMock = useClientValue(() => rawWritingMock(userId), null);
  const draft = useMemo(() => latestDraft(parseDrafts(rawDraft)), [rawDraft]);
  const mock = useMemo(() => parseWritingMock(rawMock), [rawMock]);
  const target = draft && targets.find((entry) => entry.prompt === draft.prompt);
  if (!mock && !target) return null;
  return (
    <div className="stack gap-2">
      {mock && (
        <div className="kr-wr-resume">
          <div className="min-w-0">
            <b>模擬寫作還沒交卷</b>
            <span>剩 {formatClock(remainingMs(mock.clock, 0))}，寫的字存在這台裝置</span>
          </div>
          <Link href={writingMockHref(mock)} className="btn-secondary btn-sm">
            繼續寫
          </Link>
        </div>
      )}
      {draft && target && (
        <div className="kr-wr-resume">
          <div className="min-w-0">
            <b>沒寫完的 {target.label}</b>
            <span>
              第 {target.no} 題{draft.draft.kind === "text" ? `寫到 ${countCells(draft.draft.text)} 字` : "寫了一部分"}，存在這台裝置
            </span>
          </div>
          <Link href={target.href} className="btn-secondary btn-sm">
            繼續寫
          </Link>
        </div>
      )}
    </div>
  );
}
