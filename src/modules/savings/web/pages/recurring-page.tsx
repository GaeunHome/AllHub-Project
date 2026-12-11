import Link from "next/link";
import { requireModule } from "@/core/auth";
import { parseSerialId } from "@/core/ids";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { taipeiToday } from "../../lib/dates";
import { accountBalances } from "../../lib/ledger";
import { quoteSymbols } from "../../lib/quotes";
import { cachedAccountFlows, cachedAccounts, cachedCategories, cachedHoldings, cachedQuotes, cachedRecurring } from "../../service/cached";
import { KeyFiguresSkeleton } from "../components/dashboard/skeletons";
import { SavingsPageFrame, StreamSection } from "../components/page-frame";
import { OtherRecurringList } from "../components/recurring/other-recurring-list";
import { RecurringFigureRow } from "../components/recurring/recurring-figures";
import { RegularBuyList } from "../components/recurring/regular-buy-list";
import { SalarySection } from "../components/recurring/salary-section";
import { SubscriptionList } from "../components/recurring/subscription-list";
import { SAVINGS_PATHS, type RecurringPreset } from "../paths";
import { recurringPageView } from "../recurring-view";

const PRESETS: readonly RecurringPreset[] = ["salary", "regular-buy", "subscription", "other"];

/** 網址的 add 參數 認不得的不打開 */
function presetFrom(raw: string | string[] | undefined): RecurringPreset | null {
  return PRESETS.find((preset) => preset === raw) ?? null;
}

/**
 * 站長選的分區清單 最上面一排四格 下面薪水 定期定額 訂閱 其他固定收支各一張卡 一條一列
 * 網址的 edit 只認自己的固定收支 別人的或不存在的不打開
 */
export async function RecurringSection({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("savings");
  const today = taipeiToday(new Date());
  const [accounts, flows, rules, categories, holdings, params] = await Promise.all([
    cachedAccounts(user.id),
    cachedAccountFlows(user.id, today),
    cachedRecurring(user.id),
    cachedCategories(user.id),
    cachedHoldings(user.id),
    searchParams,
  ]);

  if (accounts.length === 0) {
    return (
      <section aria-label="還沒有帳戶" className="card stack">
        <p className="text-ink">還沒有帳戶。先新增銀行帳戶，再設定薪水與每月固定的收支。</p>
        <div className="button-row">
          <Link href={SAVINGS_PATHS.addAccount} className="btn-primary">
            <Icon name="plus" className="size-4" />
            新增銀行帳戶
          </Link>
        </div>
      </section>
    );
  }

  // 定期定額確認時才要估股數 沒有定期定額就不查股價
  const symbols = quoteSymbols(holdings.filter((holding) => rules.some((rule) => rule.holdingId === holding.id)).map((holding) => holding.symbol));
  const quotes = symbols.length > 0 ? await cachedQuotes(symbols) : null;
  const view = recurringPageView({ accounts, rules, categories, holdings, quotes, balances: accountBalances(accounts, flows), today });
  const add = presetFrom(params.add);
  const editId = parseSerialId(params.edit);
  const openEditId = rules.some((rule) => rule.id === editId) ? editId : null;

  return (
    <div className="page-stack">
      <RecurringFigureRow figures={view.figures} />
      <SalarySection items={view.salaries} form={view.form} salaryAccounts={view.salaryAccounts} allocationAccounts={view.allocationAccounts} openAdd={add === "salary"} openEditId={openEditId} />
      <RegularBuyList items={view.regularBuys} form={view.form} openAdd={add === "regular-buy"} openEditId={openEditId} />
      <SubscriptionList items={view.subscriptions} monthly={view.subscriptionMonthly} form={view.form} openAdd={add === "subscription"} openEditId={openEditId} />
      <OtherRecurringList items={view.others} form={view.form} openAdd={add === "other"} openEditId={openEditId} />
    </div>
  );
}

function SectionSkeleton({ rows }: { rows: number }) {
  return (
    <div className="card p-0">
      <div className="card-row flex min-h-15 items-center justify-between gap-3 border-b border-line">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-9 w-20 rounded-lg" />
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="card-row flex min-h-16 items-center gap-3">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className={`h-4 ${i % 2 === 0 ? "w-2/5" : "w-1/3"}`} />
              <Skeleton className="h-3.5 w-1/4" />
            </div>
            <Skeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** 跟載入完的版面排得一樣 串流進來時才不會跳 */
function RecurringSkeleton() {
  return (
    <LoadingState label="載入每月固定…" className="page-stack">
      <KeyFiguresSkeleton label={null} />
      <SectionSkeleton rows={1} />
      <SectionSkeleton rows={1} />
      <SectionSkeleton rows={3} />
      <SectionSkeleton rows={3} />
    </LoadingState>
  );
}

// web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來
export function RecurringPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <SavingsPageFrame info={info} current="recurring">
      <StreamSection fallback={<RecurringSkeleton />}>
        <RecurringSection searchParams={searchParams} />
      </StreamSection>
    </SavingsPageFrame>
  );
}
