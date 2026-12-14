import { addDays, earliestOf, lastDayOfMonth, latestOf, type DateKey } from "./dates";
import { addMonths, dateToMonth, monthToDate, type MonthKey } from "./month";
import { trendStart, type AssetSnapshot } from "./trend";

// 投資頁的每月回顧 市值只能用排程記下的每一天 所以只到資料還在的月份 不給買賣建議

/** 一筆買賣 shares 買進是正的 賣出是負的 costChange 賣出是負的移除成本 持股刪掉後沒有代號與名稱 */
export type TradeRecord = { id: number; date: DateKey; symbol: string | null; name: string | null; shares: number; amount: number; costChange: number };

/** 賣出才有移除的成本與已實現損益 股數一律是正的 */
export type ReviewTrade = { id: number; date: DateKey; side: "buy" | "sell"; symbol: string | null; name: string | null; shares: number; amount: number; cost: number | null; realized: number | null };

/** 某天結束時的投資市值 這個月的目前市值是收盤日 沒有持股時是 null */
export type ReviewValue = { day: DateKey | null; value: number };

export type MonthReview = {
  month: MonthKey;
  /** 這個月的月底寫目前市值 */
  current: boolean;
  /** 上個月最後一個有記錄的日子 */
  start: ReviewValue | null;
  end: ReviewValue | null;
  change: number | null;
  /** 買進的扣款減賣出的入帳 跟市值變化同一段日子 負的是淨賣出 */
  netBuy: number;
  /** 市值變化扣掉淨買進 */
  move: number | null;
  realized: number;
  sells: number;
  /** 照成交日 新的在前 */
  trades: ReviewTrade[];
};

type ReviewInput = {
  today: DateKey;
  snapshots: readonly AssetSnapshot[];
  /** 成交日在最早那個月的月初以前就要讀到 新舊順序不拘 */
  trades: readonly TradeRecord[];
  /** 目前的總市值 讀不到股價時是 null */
  live: { value: number; date: DateKey | null } | null;
};

const lastDateOf = (month: MonthKey): DateKey => `${month}-${String(lastDayOfMonth(month)).padStart(2, "0")}`;

/** 排程每天清掉圖上看不到的日子 還沒清到的也不算 跟 TREND_DAYS 一致 */
const keptSnapshots = (today: DateKey, snapshots: readonly AssetSnapshot[]) => snapshots.filter((snapshot) => snapshot.day >= trendStart(today) && snapshot.day <= today);

/** 買賣要從這天讀起 記錄最早到圖的第一天 還沒有記錄時算這個月 */
export function reviewSince(today: DateKey): DateKey {
  const [kept, monthStart] = [trendStart(today), monthToDate(dateToMonth(today))];
  return kept < monthStart ? kept : monthStart;
}

/** 舊的在前 最早的那個月要有上個月的記錄當月初 沒有記錄時只有這個月 */
export function reviewMonths(today: DateKey, snapshots: readonly AssetSnapshot[]): MonthKey[] {
  const current = dateToMonth(today);
  const first = earliestOf(keptSnapshots(today, snapshots).map((snapshot) => snapshot.day));
  const candidate = first === null ? current : addMonths(dateToMonth(first), 1);
  const earliest = candidate < current ? candidate : current;
  const months: MonthKey[] = [];
  for (let month = earliest; month <= current; month = addMonths(month, 1)) months.push(month);
  return months;
}

/** from 之後 到 through 為止的最後一筆記錄 */
function lastRecord(snapshots: readonly AssetSnapshot[], from: DateKey, through: DateKey): ReviewValue | null {
  const day = latestOf(snapshots.filter((snapshot) => snapshot.day >= from && snapshot.day <= through).map((snapshot) => snapshot.day));
  const snapshot = day === null ? undefined : snapshots.find((candidate) => candidate.day === day);
  return snapshot ? { day: snapshot.day, value: snapshot.investment } : null;
}

// 定期定額先扣約定的金額 多的交割日退回 買進花掉的是成本那一欄
const spentOrReceived = (record: TradeRecord) => (record.shares > 0 ? record.costChange : record.amount);

function reviewTrade(record: TradeRecord): ReviewTrade {
  const base = { id: record.id, date: record.date, symbol: record.symbol, name: record.name, shares: Math.abs(record.shares), amount: spentOrReceived(record) };
  if (record.shares > 0) return { ...base, side: "buy", cost: null, realized: null };
  const cost = -record.costChange;
  return { ...base, side: "sell", cost, realized: record.amount - cost };
}

function monthReview(month: MonthKey, current: boolean, snapshots: readonly AssetSnapshot[], { today, trades, live }: ReviewInput): MonthReview {
  const previous = addMonths(month, -1);
  const start = lastRecord(snapshots, monthToDate(previous), lastDateOf(previous));
  const end = current ? (live && { day: live.date, value: live.value }) : lastRecord(snapshots, monthToDate(month), lastDateOf(month));
  // 記錄那天的買賣已經在市值裡 從隔天算到月底那一筆的那天 才跟市值變化是同一段
  const from = addDays(start?.day ?? lastDateOf(previous), 1);
  const through = current ? today : (end?.day ?? lastDateOf(month));
  const netBuy = trades.filter((trade) => trade.date >= from && trade.date <= through).reduce((sum, trade) => sum + (trade.shares > 0 ? 1 : -1) * spentOrReceived(trade), 0);
  const change = start && end ? end.value - start.value : null;
  const listed = trades
    .filter((trade) => dateToMonth(trade.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
    .map(reviewTrade);
  const sold = listed.filter((trade) => trade.side === "sell");
  return {
    month,
    current,
    start,
    end,
    change,
    netBuy,
    move: change === null ? null : change - netBuy,
    realized: sold.reduce((sum, trade) => sum + (trade.realized ?? 0), 0),
    sells: sold.length,
    trades: listed,
  };
}

/** 能看的每個月 舊的在前 最後一個是這個月 */
export function monthReviews(input: ReviewInput): MonthReview[] {
  const snapshots = keptSnapshots(input.today, input.snapshots);
  const current = dateToMonth(input.today);
  return reviewMonths(input.today, snapshots).map((month) => monthReview(month, month === current, snapshots, input));
}
