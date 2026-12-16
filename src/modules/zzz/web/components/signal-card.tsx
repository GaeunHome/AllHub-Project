import { after } from "next/server";
import Link from "next/link";
import { requireModule } from "@/core/auth";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { signalsHref } from "../../lib/urls";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedSignals } from "../../service/cached";
import { reportSignals } from "../../service/signals";
import { refreshLoginAfter } from "../cookie-flag";
import { PityBar } from "./signal-panels";
import { ZzzTitle } from "./zzz-visuals";

// 絕區零頁已經很長 這裡只放最常看的兩個頻段
const CARD_CHANNELS: readonly number[] = [2, 3];

/** 主頁的摘要 每個頻段一條保底進度 點了到調頻紀錄頁 跟頁面共用同一份快取 */
export async function SignalCard({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const read = await cachedSignals(user.id, account.id);
  after(() => reportSignals(read));
  refreshLoginAfter(user.id, account.id, read);
  return (
    <section aria-labelledby="zzz-signals-title" className="stack">
      <ZzzTitle id="zzz-signals-title">調頻紀錄</ZzzTitle>
      {read.ok ? (
        <Link href={signalsHref(account.id)} className="zzz-panel zzz-signal-card">
          <ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
            {read.summaries
              .filter((row) => CARD_CHANNELS.includes(row.channel.id))
              .map((row) => (
                <li key={row.channel.id} className="flex flex-col gap-2">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-ink">{row.channel.label}</span>
                    <span className="font-black text-ink tabular-nums">已墊 {row.pity} 抽</span>
                  </span>
                  <PityBar summary={row} />
                </li>
              ))}
          </ul>
          <span className="flex items-center gap-1 self-end text-sm font-semibold text-zzz-yellow">
            看調頻紀錄
            <Icon name="chevron-right" className="size-4" />
          </span>
        </Link>
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          {read.message}
        </p>
      )}
    </section>
  );
}

export function SignalCardSkeleton() {
  return (
    <LoadingState label="載入調頻紀錄…" className="stack">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="h-28 w-full rounded-xl" />
    </LoadingState>
  );
}
