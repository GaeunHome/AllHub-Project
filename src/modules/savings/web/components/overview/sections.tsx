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
import { assetTrend, changeFromYesterday, trendStart } from "../../../lib/trend";
import { cachedAccountDayFlows, cachedAccounts, cachedAssetDays, cachedCategories, cachedCategoryTotals, cachedPendingSettlements, cachedRecurring, cachedTradeDays } from "../../../service/cached";
import { expenseRows } from "../../expense-rows";
import { categoryOptions, salaryAccountOptions } from "../../form-options";
import { formatSignedPercent } from "../../format";
import { loadAccounts, loadChecklist } from "../../overview-data";
import { accountTiles, categoryBars, checklistRows, checklistSummary, heroView, holdingRows, quickActionsView, urgentRows, type HeroView } from "../../overview-view";
import { SAVINGS_PATHS, recordsHref } from "../../paths";
import { AssetTrendChart } from "../dashboard/asset-trend-chart";
import { Change, Quote, QuoteStrip, QuoteTag, toneClass, toneOf } from "../dashboard/quote-strip";
import { CategoryBarList } from "../dashboard/category-bars";
import { TrendChart } from "../dashboard/trend-chart";
import { flowSeries } from "../dashboard/trend-model";
import { Illustration } from "../illustration";
import { AccountRows } from "./account-tiles";
import { HoldingsTable } from "./holdings-table";
import { MonthChecklist } from "./month-checklist";
import { QuickActions } from "./quick-actions";

// 每一區各自讀資料與串流 慢或出錯只影響那一區
// 都先 requireModule 再讀 重複的快取讀取會合併 不會多查資料庫

/** 標題旁的年月 讀了登入才是動態的 不會被放進靜態的外框 */
export async function TitleMonth() {
  await requireModule("savings");
  return <span className="text-sm font-semibold text-ink-soft">{formatMonth(taipeiMonthKey(new Date()))}</span>;
}

/** 報價列 第一格是總資產與比昨天 後面是存款 投資市值 損益與信用卡未繳 */
export async function HeroSection() {
  const user = await requireModule("savings");
  const now = new Date();
  const today = taipeiToday(now);
  const [{ input, state }, days, snapshots, pending] = await Promise.all([
    loadAccounts(user.id, now),
    cachedAccountDayFlows(user.id, trendStart(today), today),
    cachedAssetDays(user.id),
    cachedPendingSettlements(user.id, today),
  ]);
  if (input.accounts.length === 0) return null;
  const live = { deposit: state.summary.deposit, investment: state.summary.investment.value };
  const change = changeFromYesterday(assetTrend({ accounts: input.accounts, flows: input.flows, days, snapshots, today: input.today, live }));
  const hero = heroView(input, state, { change, pending });
  return (
    <QuoteStrip
      id="fin-total"
      label="總資產"
      tag={hero.change && <QuoteTag>比昨天</QuoteTag>}
      amount={hero.total}
      sub={hero.change && <Change amount={hero.change.total} base={hero.total - hero.change.total} />}
      facts={<HeroFacts hero={hero} />}
    />
  );
}

function HeroFacts({ hero: { deposit, settling, investment, change, cardOwed } }: { hero: HeroView }) {
  return (
    <>
      {deposit !== null && (
        <Quote label="存款" sub={settling && settlingText(settling)}>
          {formatTwd(deposit)}
        </Quote>
      )}
      {investment !== null && (
        <Quote
          label="投資市值"
          tag={investment.priced && investment.quoteDate && <QuoteTag>{formatSlashDate(investment.quoteDate)} 收盤</QuoteTag>}
          sub={!investment.priced ? "股價暫時無法讀取" : change && <Change amount={change.investment} base={investment.value - change.investment} />}
        >
          {formatTwd(investment.value)}
        </Quote>
      )}
      {investment !== null && investment.priced && (
        <Quote label="未實現損益" tone={toneOf(investment.profit)} sub={investment.cost > 0 ? `${formatSignedPercent((investment.profit / investment.cost) * 100)} 成本 ${formatTwd(investment.cost)}` : undefined}>
          {formatSignedTwd(investment.profit)}
        </Quote>
      )}
      {cardOwed !== null && <Quote label="信用卡未繳">{formatTwd(cardOwed)}</Quote>}
    </>
  );
}

/** 銀行到交割日才扣或入帳 之後還有別天的另外寫幾天 */
function settlingText({ date, amount, later }: NonNullable<HeroView["settling"]>): string {
  const first = `${formatSlashDate(date)} ${amount < 0 ? "扣款" : "入帳"} ${formatTwd(Math.abs(amount))}`;
  return later > 0 ? `${first} 之後還有 ${later} 天` : first;
}

/** 標題列右邊的常用動作 還沒有帳戶時沒有地方可以記 開始設定就是整個總覽 */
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

/** 做完的打勾留著 沒有任何固定收支與信用卡時先請他去設定 */
export async function ChecklistSection() {
  const user = await requireModule("savings");
  const view = await loadChecklist(user.id, new Date());
  const rows = checklistRows(view);
  const { remaining } = checklistSummary(view.items);
  const urgent = urgentRows(rows).length;

  return (
    <section aria-labelledby="fin-checklist" className="card min-w-0 overflow-hidden p-0">
      <div className="px-4 pt-3.5 pb-3">
        <CardHeader id="fin-checklist" actions={view.configured && <ChecklistCount remaining={remaining} urgent={urgent} />}>
          這個月要做的事
        </CardHeader>
      </div>
      {!view.configured ? (
        <div className="px-4 pb-4">
          <IllustratedNote illustration="no-recurring" text="還沒有固定收支與信用卡。設定薪水、房租這類每個月都有的事，到期時會列在這裡提醒你。">
            <Link href={SAVINGS_PATHS.recurring} className="btn-secondary">
              設定薪水與每月固定
              <Icon name="chevron-right" className="size-4" />
            </Link>
          </IllustratedNote>
        </div>
      ) : (
        <>
          {remaining === 0 && (
            <div className="px-4 pb-4">
              <IllustratedNote illustration="all-done" text={rows.length === 0 ? "這個月沒有要做的事。" : "這個月要做的都做完了。"} />
            </div>
          )}
          {rows.length > 0 && <MonthChecklist rows={rows} payFromAccounts={view.payFromAccounts} salaryAccounts={view.salaryAccounts} categories={view.categories} today={view.today} />}
        </>
      )}
    </section>
  );
}

/** 逾期與待填帳單要先處理 跟首頁的今天要注意同一份 用橙色 */
function ChecklistCount({ remaining, urgent }: { remaining: number; urgent: number }) {
  if (urgent > 0) return <span className="fin-warn text-sm font-semibold">{urgent} 件要先處理</span>;
  return <span className="text-sm font-medium text-ink">{remaining > 0 ? `還有 ${remaining} 件要做` : "都做完了"}</span>;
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

/**
 * 本月的收入 支出與結餘照分類的合計 收入是漲的紅 支出是跌的綠 站長要的
 * 下面是分類支出 有預算的畫已用多少 超過的是橙色 點一列到紀錄頁篩好那個分類
 */
export async function MonthFlowSection() {
  const user = await requireModule("savings");
  const [categories, totals] = await Promise.all([cachedCategories(user.id), cachedCategoryTotals(user.id)]);
  const month = taipeiMonthKey(new Date());
  const { income, expense, saved } = monthTotals(totals, month);
  const bars = categoryBars(expenseRows(categories, totals, month));
  return (
    <section aria-labelledby="fin-month" className="card min-w-0 overflow-hidden p-0">
      <div className="px-4 pt-3.5 pb-3">
        <CardHeader
          id="fin-month"
          actions={
            <Link href={recordsHref()} className="card-header-link">
              全部紀錄
              <Icon name="chevron-right" className="size-4" />
            </Link>
          }
        >
          {formatMonth(month)}收支
        </CardHeader>
      </div>
      <dl className="fin-flow">
        <div>
          <dt>收入</dt>
          <dd className={toneClass(toneOf(income))}>{income > 0 ? formatSignedTwd(income) : formatTwd(0)}</dd>
        </div>
        <div>
          <dt>支出</dt>
          <dd className={toneClass(expense > 0 ? "down" : undefined)}>{expense > 0 ? formatSignedTwd(-expense) : formatTwd(0)}</dd>
        </div>
        <div>
          <dt>{saved < 0 ? "多花" : "結餘"}</dt>
          <dd>{formatTwd(Math.abs(saved))}</dd>
        </div>
      </dl>
      <div className="stack p-4">
        <h3 className="flex items-center gap-1 text-sm font-semibold text-ink">
          分類支出
          <InfoTip label="橫條怎麼看">有預算的畫已用多少，沒有預算的畫佔本月支出的比例</InfoTip>
        </h3>
        {bars.length === 0 ? <p className="text-ink">本月還沒有支出</p> : <CategoryBarList bars={bars} />}
      </div>
    </section>
  );
}

/** 啟用中的證券帳戶的持股 照市值由大到小 買賣在投資頁 沒有持股時不出現 */
export async function HoldingsSection() {
  const user = await requireModule("savings");
  const { input, state } = await loadAccounts(user.id, new Date());
  const rows = holdingRows(input, state);
  if (rows.length === 0) return null;
  return <HoldingsTable rows={rows} />;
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
  const since = trendStart(today);
  const [{ input, state }, days, snapshots, trades] = await Promise.all([loadAccounts(user.id, now), cachedAccountDayFlows(user.id, since, today), cachedAssetDays(user.id), cachedTradeDays(user.id, since)]);
  const live = { deposit: state.summary.deposit, investment: state.summary.investment.value };
  const points = assetTrend({ accounts: input.accounts, flows: input.flows, days, snapshots, today: input.today, live });
  return points.length === 0 ? null : <AssetTrendChart points={points} today={input.today} trades={trades} />;
}

/** 啟用中的帳戶一個一列 跟總資產同一份 存款寫還沒交割的 信用卡寫未繳 */
export async function AccountsSection() {
  const user = await requireModule("savings");
  const now = new Date();
  const [{ input, state }, pending] = await Promise.all([loadAccounts(user.id, now), cachedPendingSettlements(user.id, taipeiToday(now))]);
  const tiles = accountTiles(input, state);
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="fin-accounts" className="card min-w-0 overflow-hidden p-0">
      <div className="px-4 pt-3.5 pb-3">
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
      </div>
      <AccountRows tiles={tiles} pending={pending} />
    </section>
  );
}
