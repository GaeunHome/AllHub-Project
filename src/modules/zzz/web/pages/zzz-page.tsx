import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { PageTheme } from "@/core/ui/page-theme";
import { cachedAccounts } from "../../service/cached";
import { pickAccount } from "../account-tabs";
import { AccountProfile, AccountProfileSkeleton } from "../components/account-profile";
import { AccountSettings } from "../components/account-settings";
import { AccountTabs } from "../components/account-tabs";
import { AgentsPanel, AgentsPanelSkeleton } from "../components/agents-panel";
import { CheckinPanel, CheckinPanelSkeleton } from "../components/checkin-panel";
import { LinkAccountForm } from "../components/link-account-form";
import { NotePanel, NotePanelSkeleton } from "../components/note-panel";
import { RedeemPanel } from "../components/redeem-panel";
import { SignalCard, SignalCardSkeleton } from "../components/signal-card";
import { ZzzBanner } from "../components/zzz-banner";

// web 不能 import 模組根目錄 info 由 src/app 傳進來
// theme-zzz 不論外觀都是深色 導覽列不變
export function ZzzPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-zzz page-stack">
      <ZzzBanner info={info} />
      <Suspense fallback={<AccountProfileSkeleton />}>
        <AccountArea searchParams={searchParams} />
      </Suspense>
    </PageTheme>
  );
}

/**
 * 一次只看一個帳號 用網址參數 account 選 下面每一塊都只顯示它
 * 只從自己的帳號裡選 別人的 id 當作不存在
 */
export async function AccountArea({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("zzz");
  const accounts = await cachedAccounts(user.id);
  const account = pickAccount(accounts, (await searchParams).account);
  if (!account) return <LinkAccountForm variant="hero" />;

  return (
    <div className="page-stack">
      <div className="stack">
        <AccountTabs accounts={accounts} selectedId={account.id} />
        {/* 每塊各自查各自串流不互相等 key 讓切換帳號時重新顯示骨架 */}
        <Suspense key={`profile-${account.id}`} fallback={<AccountProfileSkeleton />}>
          <AccountProfile account={account} />
        </Suspense>
      </div>
      <div className="zzz-columns">
        <Suspense key={`note-${account.id}`} fallback={<NotePanelSkeleton />}>
          <NotePanel account={account} />
        </Suspense>
        <div className="page-stack">
          <Suspense key={`checkin-${account.id}`} fallback={<CheckinPanelSkeleton />}>
            <CheckinPanel account={account} />
          </Suspense>
          <RedeemPanel key={`redeem-${account.id}`} account={account} />
        </div>
      </div>
      <Suspense key={`signals-${account.id}`} fallback={<SignalCardSkeleton />}>
        <SignalCard account={account} />
      </Suspense>
      <Suspense key={`agents-${account.id}`} fallback={<AgentsPanelSkeleton />}>
        <AgentsPanel account={account} />
      </Suspense>
      <AccountSettings account={account} />
      <LinkAccountForm variant="button" />
    </div>
  );
}
