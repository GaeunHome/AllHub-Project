import { after } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { BackLink } from "@/core/ui/back-link";
import { EmptyState } from "@/core/ui/empty-state";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { PageTheme } from "@/core/ui/page-theme";
import type { ChannelSummary, SignalTickets } from "../../lib/signals";
import { accountHref, signalsHref, ZZZ_HREF } from "../../lib/urls";
import { cachedAccounts, cachedSignals } from "../../service/cached";
import { reportSignals } from "../../service/signals";
import { pickAccount } from "../account-tabs";
import { AccountTabs } from "../components/account-tabs";
import { ChannelDetail, ChannelTabs, TicketStrip } from "../components/signal-panels";
import { ZzzTitle } from "../components/zzz-visuals";
import { refreshLoginAfter } from "../cookie-flag";
import { pickChannel, shownChannels } from "../signals-view";

// web 不能 import 模組根目錄 info 由 src/app 傳進來
export function ZzzSignalsPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-zzz page-stack">
      <Suspense fallback={<SignalsSkeleton />}>
        <SignalsArea searchParams={searchParams} />
      </Suspense>
    </PageTheme>
  );
}

/** 帳號與頻段都在網址上 重新整理也保留 帳號只從自己的裡面選 */
export async function SignalsArea({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("zzz");
  const params = await searchParams;
  const accounts = await cachedAccounts(user.id);
  const account = pickAccount(accounts, params.account);
  if (!account) {
    return (
      <EmptyState
        icon="videotape"
        title="還沒有連結 HoYoLAB 帳號"
        action={
          <Link href={ZZZ_HREF} className="btn-secondary">
            連結帳號
          </Link>
        }
      />
    );
  }
  const read = await cachedSignals(user.id, account.id);
  after(() => reportSignals(read));
  refreshLoginAfter(user.id, account.id, read);

  return (
    <div className="page-stack">
      <div className="stack">
        <AccountTabs accounts={accounts} selectedId={account.id} hrefOf={signalsHref} />
        <BackLink href={accountHref(account.id)}>{account.nickname ?? "絕區零"}</BackLink>
        <ZzzTitle info={<InfoTip label="調頻紀錄的說明">來自 HoYoLAB 官方，只有 S 級與已墊幾抽，最多是 30 分鐘前的資料</InfoTip>}>調頻紀錄</ZzzTitle>
      </div>
      {read.ok ? (
        <SignalsBody accountId={account.id} tickets={read.tickets} summaries={read.summaries} requested={params.channel} />
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          {read.message}
        </p>
      )}
    </div>
  );
}

function SignalsBody({ accountId, tickets, summaries, requested }: { accountId: number; tickets: SignalTickets; summaries: ChannelSummary[]; requested: string | string[] | undefined }) {
  const shown = shownChannels(summaries);
  const selected = pickChannel(shown, requested);
  return (
    <>
      <TicketStrip tickets={tickets} />
      <ChannelTabs accountId={accountId} summaries={shown} selectedId={selected.channel.id} />
      <ChannelDetail summary={selected} />
    </>
  );
}

function SignalsSkeleton() {
  return (
    <LoadingState label="載入調頻紀錄…" className="page-stack">
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-20 w-full rounded-xl" />
      <div className="zzz-channels">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 w-full rounded-xl" />
    </LoadingState>
  );
}
