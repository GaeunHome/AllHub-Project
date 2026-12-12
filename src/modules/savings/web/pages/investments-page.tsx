import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { taipeiToday, type DateKey } from "../../lib/dates";
import { accountBalances } from "../../lib/ledger";
import { quoteSymbols } from "../../lib/quotes";
import { monthReviews, reviewSince } from "../../lib/review";
import { cachedAccountFlows, cachedAccounts, cachedAssetDays, cachedCategories, cachedHoldings, cachedQuotes, cachedRecurring, cachedTradeRecords } from "../../service/cached";
import { CARD_GRID, INVESTMENTS_COLUMNS, INVESTMENTS_HOLDINGS, INVESTMENTS_REGULAR, INVESTMENTS_SIDE } from "../components/dashboard/layout";
import { FactsSkeleton, HeroSkeleton } from "../components/dashboard/skeletons";
import { AllocationCard } from "../components/investments/allocation-card";
import { BrokerageList } from "../components/investments/brokerage-list";
import { MonthReviewCard } from "../components/investments/month-review";
import { SummaryCard } from "../components/investments/summary-card";
import { SavingsPageFrame, StreamSection } from "../components/page-frame";
import { RegularBuyList } from "../components/recurring/regular-buy-list";
import { depositOptions } from "../form-options";
import { investmentsView } from "../investments-view";
import { recurringPageView } from "../recurring-view";

/**
 * 總市值在橫幅裡 下面是證券帳戶 持股配置與每月回顧 定期定額 沒有持股時不查股價
 * 橫幅的總市值與下面的清單各自串流 讀到的是同一份快取
 */
async function readBase(userId: string) {
  const today = taipeiToday(new Date());
  const [accounts, flows, holdings, rules] = await Promise.all([cachedAccounts(userId), cachedAccountFlows(userId, today), cachedHoldings(userId), cachedRecurring(userId)]);
  return { accounts, flows, holdings, rules };
}

function quotesOf(holdings: readonly { symbol: string }[]) {
  const symbols = quoteSymbols(holdings.map((holding) => holding.symbol));
  return symbols.length > 0 ? cachedQuotes(symbols) : null;
}

/** 每月回顧的市值只有排程記下的日子 買賣從還有記錄的第一天讀起 */
async function readReview(userId: string, today: DateKey) {
  const [snapshots, trades] = await Promise.all([cachedAssetDays(userId), cachedTradeRecords(userId, reviewSince(today))]);
  return { snapshots, trades };
}

/** 還沒有證券帳戶時沒有數字可以寫 */
export async function InvestmentsHero() {
  const user = await requireModule("savings");
  const base = await readBase(user.id);
  const view = investmentsView({ ...base, quotes: await quotesOf(base.holdings), today: taipeiToday(new Date()) });
  return view.brokerages.length > 0 ? <SummaryCard summary={view.summary} /> : null;
}

export async function InvestmentsSection({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireModule("savings");
  const today = taipeiToday(new Date());
  const [base, categories, params] = await Promise.all([readBase(user.id), cachedCategories(user.id), searchParams]);
  const { accounts, flows, holdings, rules } = base;
  // 還沒有證券帳戶時沒有東西可以回顧 不讀
  const investing = accounts.some((account) => account.kind === "investment" && account.active);
  const [quotes, review] = await Promise.all([quotesOf(holdings), investing ? readReview(user.id, today) : null]);
  const view = investmentsView({ ...base, quotes, today });
  const regular = recurringPageView({ accounts, rules, categories, holdings, quotes, balances: accountBalances(accounts, flows), today });
  const deposits = accounts.filter((account) => account.kind === "deposit").map(({ id, name, active }) => ({ id, name, active }));
  const brokerages = <BrokerageList view={view} depositAccounts={depositOptions(accounts)} payFromAccounts={deposits} today={today} openAdd={params.add === "investment"} />;
  const regularBuys = (view.brokerages.length > 0 || regular.regularBuys.length > 0) && <RegularBuyList items={regular.regularBuys} form={regular.form} linkToInvestments={false} />;

  if (!review) {
    return (
      <div className="page-stack">
        {brokerages}
        {regularBuys}
      </div>
    );
  }
  // 這個月的月底用總市值 跟排程記下的每一天同一套算法 讀不到股價時寫不出來
  const live = view.summary.priced ? { value: view.summary.value, date: view.summary.quoteDate } : null;
  return (
    <div className={INVESTMENTS_COLUMNS}>
      <div className={INVESTMENTS_HOLDINGS}>{brokerages}</div>
      <div className={INVESTMENTS_SIDE}>
        {view.allocation && <AllocationCard allocation={view.allocation} />}
        <MonthReviewCard reviews={monthReviews({ today, snapshots: review.snapshots, trades: review.trades, live })} />
      </div>
      {regularBuys && <div className={INVESTMENTS_REGULAR}>{regularBuys}</div>}
    </div>
  );
}

/** 跟載入完的版面排得一樣 串流進來時才不會跳 右欄是持股配置與每月回顧 */
function InvestmentsSkeleton() {
  return (
    <LoadingState label="載入投資…" className={INVESTMENTS_COLUMNS}>
      <div className={`stack ${INVESTMENTS_HOLDINGS}`}>
        <Skeleton className="h-7 w-32" />
        <div className={CARD_GRID}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="card stack">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-9 w-40" />
              <FactsSkeleton widths={["w-24", "w-16", "w-16", "w-16"]} />
            </div>
          ))}
        </div>
      </div>
      <div className={INVESTMENTS_SIDE}>
        {[0, 1].map((i) => (
          <div key={i} className="card stack">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-2.5 w-full" />
            <FactsSkeleton widths={["w-24", "w-20", "w-24", "w-16"]} />
          </div>
        ))}
      </div>
    </LoadingState>
  );
}

// web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來
export function InvestmentsPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <SavingsPageFrame
      info={info}
      current="investments"
      hero={
        <StreamSection fallback={<HeroSkeleton label="載入總市值…" />}>
          <InvestmentsHero />
        </StreamSection>
      }
    >
      <StreamSection fallback={<InvestmentsSkeleton />}>
        <InvestmentsSection searchParams={searchParams} />
      </StreamSection>
    </SavingsPageFrame>
  );
}
