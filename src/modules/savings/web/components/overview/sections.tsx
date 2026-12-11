import Link from "next/link";
import type { ReactNode } from "react";
import { requireModule } from "@/core/auth";
import { taipeiMonthKey } from "@/core/time";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { CardHeader } from "@/core/ui/page-header";
import { formatSlashDate, taipeiToday } from "../../../lib/dates";
import { accountStartDate, monthTotals } from "../../../lib/ledger";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import { dateToMonth, formatMonth } from "../../../lib/month";
import { assetTrend, trendStart } from "../../../lib/trend";
import { cachedAccountDayFlows, cachedAccounts, cachedAssetDays, cachedCategories, cachedCategoryTotals, cachedRecurring } from "../../../service/cached";
import { expenseRows } from "../../expense-rows";
import { categoryOptions, salaryAccountOptions } from "../../form-options";
import { loadAccounts, loadChecklist } from "../../overview-data";
import { accountTiles, categoryBars, checklistRows, checklistSummary, heroView, keyFigures, quickActionsView, urgentRows, type HeroView } from "../../overview-view";
import { SAVINGS_PATHS, recordsHref } from "../../paths";
import { AssetTrendChart } from "../dashboard/asset-trend-chart";
import { BannerFact, BannerFigure } from "../dashboard/banner-figure";
import { CategoryBarList } from "../dashboard/category-bars";
import { TrendChart } from "../dashboard/trend-chart";
import { flowSeries } from "../dashboard/trend-model";
import { Illustration } from "../illustration";
import { AccountTileGrid } from "./account-tiles";
import { KeyFigureRow } from "./key-figures";
import { MonthChecklist } from "./month-checklist";
import { QuickActions } from "./quick-actions";

// 每一區各自讀資料與串流 慢或出錯只影響那一區
// 都先 requireModule 再讀 重複的快取讀取會合併 不會多查資料庫

/** 橫幅標題旁的年月 讀了登入才是動態的 不會被放進靜態的外框 */
export async function BannerMonth() {
  await requireModule("savings");
  return <span className="text-sm font-semibold tracking-wide text-white/90">{formatMonth(taipeiMonthKey(new Date()))}</span>;
}

/** 一頁只有一個大數字 下面一排小格是各類帳戶的合計 */
export async function HeroSection() {
  const user = await requireModule("savings");
  const { input, state } = await loadAccounts(user.id, new Date());
  if (input.accounts.length === 0) return null;
  const hero = heroView(input, state);
  return <BannerFigure id="fin-total" label="總資產" amount={hero.total} facts={<HeroFacts hero={hero} />} />;
}

function HeroFacts({ hero: { deposit, investment, cardOwed } }: { hero: HeroView }) {
  if (deposit === null && investment === null && cardOwed === null) return null;
  return (
    <>
      {deposit !== null && (
        <BannerFact label="存款">
          {formatTwd(deposit)}
        </BannerFact>
      )}
      {investment !== null && (
        <BannerFact label="投資市值">
          {formatTwd(investment.value)}
        </BannerFact>
      )}
      {investment !== null && <ProfitFact investment={investment} />}
      {cardOwed !== null && (
        <BannerFact label="信用卡未繳">
          {formatTwd(cardOwed)}
        </BannerFact>
      )}
    </>
  );
}

/** 讀不到股價時市值是先用成本算的 不寫損益 */
function ProfitFact({ investment }: { investment: NonNullable<HeroView["investment"]> }) {
  if (!investment.priced) {
    return (
      <BannerFact label="股價">
        暫時無法讀取
      </BannerFact>
    );
  }
  const label = investment.quoteDate === null ? "損益" : `損益（${formatSlashDate(investment.quoteDate)} 收盤）`;
  return (
    <BannerFact label={label}>
      {formatSignedTwd(investment.profit)}
    </BannerFact>
  );
}

/** 橫幅右邊的常用動作 還沒有帳戶時沒有地方可以記 開始設定就是整個總覽 */
export async function QuickActionsSection() {
  const user = await requireModule("savings");
  const [{ input, state }, categories, rules] = await Promise.all([loadAccounts(user.id, new Date()), cachedCategories(user.id), cachedRecurring(user.id)]);
  if (input.accounts.length === 0) return null;
  return (
    <QuickActions
      view={quickActionsView(input, state, categories, rules)}
      salary={{ accounts: salaryAccountOptions(input.accounts, state.balances, state.withHoldings), categories: categoryOptions(categories), today: input.today }}
    />
  );
}

/** 一排四格 收支照分類的合計 要先處理的件數跟這個月要做的事同一份 */
export async function KeyFiguresSection() {
  const user = await requireModule("savings");
  const now = new Date();
  const [totals, checklist] = await Promise.all([cachedCategoryTotals(user.id), loadChecklist(user.id, now)]);
  const figures = keyFigures(monthTotals(totals, taipeiMonthKey(now)), urgentRows(checklistRows(checklist)));
  return <KeyFigureRow figures={figures} />;
}

/** 做完的打勾留著 沒有任何固定收支與信用卡時先請他去設定 */
export async function ChecklistSection() {
  const user = await requireModule("savings");
  const view = await loadChecklist(user.id, new Date());
  const rows = checklistRows(view);
  const { remaining } = checklistSummary(view.items);

  return (
    <section aria-labelledby="fin-checklist" className="card stack @container min-w-0">
      <CardHeader id="fin-checklist" actions={view.configured && <span className="text-sm font-medium text-ink">{remaining > 0 ? `還有 ${remaining} 件要做` : "都做完了"}</span>}>
        這個月要做的事
      </CardHeader>
      {!view.configured ? (
        <IllustratedNote illustration="no-recurring" text="還沒有固定收支與信用卡。設定薪水、房租這類每個月都有的事，到期時會列在這裡提醒你。">
          <Link href={SAVINGS_PATHS.recurring} className="btn-secondary">
            設定薪水與每月固定
            <Icon name="chevron-right" className="size-4" />
          </Link>
        </IllustratedNote>
      ) : (
        <>
          {remaining === 0 && <IllustratedNote illustration="all-done" text={rows.length === 0 ? "這個月沒有要做的事。" : "這個月要做的都做完了。"} />}
          {rows.length > 0 && <MonthChecklist rows={rows} payFromAccounts={view.payFromAccounts} salaryAccounts={view.salaryAccounts} categories={view.categories} today={view.today} />}
        </>
      )}
    </section>
  );
}

function IllustratedNote({ illustration, text, children }: { illustration: "no-recurring" | "all-done"; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <Illustration name={illustration} className="w-24 shrink-0" />
      <div className="flex min-w-48 flex-1 flex-col items-start gap-3">
        <p className="text-ink">{text}</p>
        {children}
      </div>
    </div>
  );
}

/** 支出分類照金額排 有預算的畫已用多少 超過的是紅色 點一列到紀錄頁篩好那個分類 */
export async function CategorySpendSection() {
  const user = await requireModule("savings");
  const [categories, totals] = await Promise.all([cachedCategories(user.id), cachedCategoryTotals(user.id)]);
  const bars = categoryBars(expenseRows(categories, totals, taipeiMonthKey(new Date())));
  return (
    <section aria-labelledby="fin-categories" className="card stack min-w-0 overflow-hidden">
      <CardHeader
        id="fin-categories"
        actions={
          <Link href={recordsHref()} className="card-header-link">
            全部紀錄
            <Icon name="chevron-right" className="size-4" />
          </Link>
        }
      >
        <span className="inline-flex items-center gap-1">
          本月分類支出
          <InfoTip label="橫條怎麼看">有預算的畫已用多少，沒有預算的畫佔本月支出的比例</InfoTip>
        </span>
      </CardHeader>
      {bars.length === 0 ? <p className="text-ink">本月還沒有支出</p> : <CategoryBarList bars={bars} />}
    </section>
  );
}

/** 到本月為止最多 12 個月 從帳戶開始記帳或第一筆紀錄的月份開始 */
export async function TrendSection() {
  const user = await requireModule("savings");
  const [accounts, totals] = await Promise.all([cachedAccounts(user.id), cachedCategoryTotals(user.id)]);
  const current = taipeiMonthKey(new Date());
  return <TrendChart points={flowSeries(totals, accounts.map((account) => dateToMonth(accountStartDate(account))), current)} current={current} />;
}

/**
 * 使用者選的近 60 天每天記一筆 今天用總覽上面的總資產
 * 沒有啟用中的存款或投資帳戶時整張不出現
 */
export async function AssetTrendSection() {
  const user = await requireModule("savings");
  const now = new Date();
  const today = taipeiToday(now);
  const [{ input, state }, days, snapshots] = await Promise.all([loadAccounts(user.id, now), cachedAccountDayFlows(user.id, trendStart(today), today), cachedAssetDays(user.id)]);
  const live = { deposit: state.summary.deposit, investment: state.summary.investment.value };
  const points = assetTrend({ accounts: input.accounts, flows: input.flows, days, snapshots, today: input.today, live });
  return points.length === 0 ? null : <AssetTrendChart points={points} today={input.today} />;
}

/** 啟用中的帳戶各一張小卡 帳戶頁不用市值 這裡要 跟總資產同一份 */
export async function AccountsSection() {
  const user = await requireModule("savings");
  const { input, state } = await loadAccounts(user.id, new Date());
  const tiles = accountTiles(input, state);
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="fin-accounts" className="card stack min-w-0">
      <CardHeader
        id="fin-accounts"
        actions={
          <Link href={SAVINGS_PATHS.accounts} className="card-header-link">
            全部
            <Icon name="chevron-right" className="size-4" />
          </Link>
        }
      >
        帳戶
      </CardHeader>
      <AccountTileGrid tiles={tiles} />
    </section>
  );
}
