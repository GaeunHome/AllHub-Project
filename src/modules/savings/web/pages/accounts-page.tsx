import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { taipeiToday } from "../../lib/dates";
import { cachedCategories, cachedPendingSettlements, cachedRecurring } from "../../service/cached";
import { accountsPageView } from "../accounts-view";
import { AccountsBoard } from "../components/accounts/accounts-board";
import { AccountsPageSkeleton } from "../components/accounts/accounts-skeleton";
import { SavingsPageFrame, StreamSection } from "../components/page-frame";
import { depositOptions, entryFormOptions } from "../form-options";
import { loadAccounts } from "../overview-data";

/**
 * 存款與信用卡 證券帳戶在投資頁 所以不查股價
 * 從別頁連過來帶 add=deposit 或 credit 時打開新增的視窗
 */
async function AccountsLoader({ searchParams }: { searchParams?: SearchParams } = {}) {
  const user = await requireModule("savings");
  const now = new Date();
  const [{ input, state }, categories, rules, pending, params] = await Promise.all([
    loadAccounts(user.id, now, { quotes: false }),
    cachedCategories(user.id),
    cachedRecurring(user.id),
    cachedPendingSettlements(user.id, taipeiToday(now)),
    searchParams,
  ]);
  const { accounts, today } = input;
  const add = params?.add;

  return (
    <AccountsBoard
      view={accountsPageView(input, state, rules, pending)}
      context={{ options: entryFormOptions(accounts, categories, today, state.withHoldings), depositAccounts: depositOptions(accounts), today }}
      openAdd={add === "deposit" || add === "credit" ? add : null}
    />
  );
}

// web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來
export function AccountsPage({ info, searchParams }: { info: ModuleInfo; searchParams?: SearchParams }) {
  return (
    <SavingsPageFrame info={info} current="accounts">
      <StreamSection fallback={<AccountsPageSkeleton />}>
        <AccountsLoader searchParams={searchParams} />
      </StreamSection>
    </SavingsPageFrame>
  );
}
