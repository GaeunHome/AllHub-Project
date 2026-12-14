import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { Icon } from "@/core/ui/icon";
import { PageHeader } from "@/core/ui/page-header";
import { cachedAccounts } from "../../service/cached";
import { pickAccount } from "../account-tabs";
import { AccountProfile, AccountProfileSkeleton } from "../components/account-profile";
import { AccountTabs } from "../components/account-tabs";
import { LinkAccountForm } from "../components/link-account-form";

// web 不能 import 模組根目錄 info 由 src/app 傳進來
export function ZzzPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <div data-accent={info.accent} className="page-stack">
      <PageHeader icon={<Icon src={info.icon} />} title={info.name} />
      <Suspense fallback={<AccountProfileSkeleton />}>
        <AccountArea searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * 一次只看一個帳號 用網址參數 account 選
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
        {/* key 讓切換帳號時重新顯示骨架 */}
        <Suspense key={`profile-${account.id}`} fallback={<AccountProfileSkeleton />}>
          <AccountProfile account={account} />
        </Suspense>
      </div>
      <LinkAccountForm variant="button" />
    </div>
  );
}
