// 投資頁的持股配置 啟用中的證券帳戶的持股合起來照市值算 不給買賣建議

/** 一檔持股 市值是 valueHolding 算好的 跟總市值同一套 priced 是有收盤價 */
export type AllocationHolding = { symbol: string; name: string; shares: number; value: number; priced: boolean };

export type AllocationKind = "etf" | "stock";

/** concentrated 是個股佔持股市值超過四成 畫成橙色 */
export type AllocationRow = { symbol: string; name: string; kind: AllocationKind; value: number; percent: number; concentrated: boolean };

export type AllocationGroup = { kind: AllocationKind; value: number; percent: number };

/** 有一檔讀不到收盤價時 priced 是 false 不把成本當市值算比例 */
export type HoldingAllocation = { priced: true; total: number; groups: AllocationGroup[]; rows: AllocationRow[] } | { priced: false };

/** 站長的決定 只提醒個股 ETF 本來就分散 */
export const STOCK_LIMIT_PERCENT = 40;

// 台股 ETF 的代號都是 00 開頭 債券 ETF 也是
export const allocationKind = (symbol: string): AllocationKind => (symbol.startsWith("00") ? "etf" : "stock");

/** 到小數一位 跟畫面寫的一樣 超過四成照寫出來的數字判斷 才不會寫 40.0% 又說超過 */
const percentOf = (value: number, total: number) => (total > 0 ? Math.round((value * 1000) / total) / 10 : 0);

/** 同一檔放在兩個證券帳戶合成一列 照市值由大到小 0 股的不列 沒有持股是 null */
export function holdingAllocation(holdings: readonly AllocationHolding[]): HoldingAllocation | null {
  const held = holdings.filter((holding) => holding.shares > 0);
  if (held.length === 0) return null;
  if (held.some((holding) => !holding.priced)) return { priced: false };

  const bySymbol = new Map<string, { name: string; value: number }>();
  for (const holding of held) {
    const merged = bySymbol.get(holding.symbol);
    if (merged) merged.value += holding.value;
    else bySymbol.set(holding.symbol, { name: holding.name, value: holding.value });
  }
  const total = held.reduce((sum, holding) => sum + holding.value, 0);
  const rows = [...bySymbol]
    .map(([symbol, { name, value }]): AllocationRow => {
      const kind = allocationKind(symbol);
      const percent = percentOf(value, total);
      return { symbol, name, kind, value, percent, concentrated: kind === "stock" && percent > STOCK_LIMIT_PERCENT };
    })
    .sort((a, b) => b.value - a.value || a.symbol.localeCompare(b.symbol));
  const groups = (["etf", "stock"] as const).flatMap((kind): AllocationGroup[] => {
    const members = rows.filter((row) => row.kind === kind);
    if (members.length === 0) return [];
    const value = members.reduce((sum, row) => sum + row.value, 0);
    return [{ kind, value, percent: percentOf(value, total) }];
  });
  return { priced: true, total, groups, rows };
}
