import "server-only";
import { errorKind, logError } from "@/core/errors";
import { HttpStatusError, readExternalJson } from "@/core/external-url";
import { QuoteFormatError, parseTpexQuotes, parseTwseQuotes, type Quote } from "../lib/quotes";

// OpenAPI 一天更新一次 是前一個交易日的收盤價
// 證交所網站的使用條款不准程式下載 所以沒有歷史股價

type Source = { label: string; url: string; parse: (json: unknown) => Quote[] };

const SOURCES: Source[] = [
  { label: "證交所", url: "https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL", parse: parseTwseQuotes },
  { label: "櫃買中心", url: "https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes", parse: parseTpexQuotes },
];

// 頁面在等股價 兩個來源同時讀 各自等不到就放棄
const SOURCE_TIMEOUT_MS = 8_000;
// 真的清單上市約 1,381 筆 上櫃約 1,012 筆 太少多半是對方只回了一部分
const MIN_QUOTES = 100;

/** 只回了一部分的清單當成讀不到 不然會說查無此代號 也會快取一整個小時 */
class QuoteShortError extends Error {
  name = "QuoteShortError";
  constructor(readonly count: number) {
    super(`只有 ${count} 筆`);
  }
}

/** 系統狀態上的原因 跟 log 一樣只寫種類 狀態碼與筆數 不寫回應內容 */
function reasonOf(error: unknown): string {
  if (error instanceof HttpStatusError) return `回 HTTP ${error.status}`;
  if (error instanceof QuoteShortError) return `只回了 ${error.count} 筆`;
  if (error instanceof QuoteFormatError) return "回應格式不對";
  const kind = errorKind(error);
  const known: Record<string, string> = { SyntaxError: "回應不是 JSON", TimeoutError: "逾時", AbortError: "連線中斷", TypeError: "連不上" };
  return known[kind] ?? `出錯（${kind}）`;
}

type SourceRead = { label: string; quotes: Quote[]; reason: null } | { label: string; quotes: null; reason: string };

/** 讀不到時 quotes 是 null reason 給系統狀態看 log 只記錯誤種類 狀態碼與筆數 */
async function readSource(source: Source, fetchImpl?: typeof fetch): Promise<SourceRead> {
  const what = `讀不到${source.label}的收盤價`;
  let failure: unknown;
  const quotes = await readExternalJson(source.url, { module: "savings", what, parse: source.parse, timeoutMs: SOURCE_TIMEOUT_MS, fetchImpl, onError: (error) => (failure = error) });
  if (quotes === null) return { label: source.label, quotes: null, reason: reasonOf(failure) };
  if (quotes.length < MIN_QUOTES) {
    const short = new QuoteShortError(quotes.length);
    logError("savings", what, short, quotes.length);
    return { label: source.label, quotes: null, reason: reasonOf(short) };
  }
  return { label: source.label, quotes, reason: null };
}

/**
 * 兩個都讀不到才是 ok false 只讀到一個時回那一個 complete 是 false
 * problem 寫進系統狀態 直接看得出是哪一邊 為什麼 不用翻 log
 */
export async function fetchQuotes(fetchImpl?: typeof fetch): Promise<{ ok: true; quotes: Quote[]; complete: boolean; problem: string | null } | { ok: false; problem: string }> {
  const results = await Promise.all(SOURCES.map((source) => readSource(source, fetchImpl)));
  const failed = results.filter((result) => result.quotes === null);
  if (failed.length === results.length) return { ok: false, problem: `兩邊的收盤價都讀不到（${failed.map((result) => `${result.label}${result.reason}`).join("，")}）` };
  const problem = failed.length === 0 ? null : failed.map((result) => `讀不到${result.label}的收盤價（${result.reason}）`).join("，");
  return { ok: true, quotes: results.flatMap((result) => result.quotes ?? []), complete: failed.length === 0, problem };
}

/** 新增持股時確認代號 有一個清單沒讀到就不能說查無此代號 */
export async function findQuote(symbol: string, fetchImpl?: typeof fetch): Promise<{ quote: Quote } | { quote: null; complete: boolean }> {
  const result = await fetchQuotes(fetchImpl);
  if (!result.ok) return { quote: null, complete: false };
  const quote = result.quotes.find((candidate) => candidate.symbol === symbol);
  return quote ? { quote } : { quote: null, complete: result.complete };
}
