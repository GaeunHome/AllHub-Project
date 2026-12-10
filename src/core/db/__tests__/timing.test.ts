import dc from "node:diagnostics_channel";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SLOW_QUERY_MS, SUMMARY_EVERY, percentile, queryLabel, summaryLine, watchDatabaseTiming } from "../timing";

describe("資料庫耗時的紀錄：只記耗時、指令與資料表，不記 SQL 與參數（log 不能有個資）", () => {
  it("queryLabel 只留指令與第一個資料表", () => {
    expect(queryLabel('select "id", "username" from "core_users" where "username" = $1')).toBe("select core_users");
    expect(queryLabel('insert into "savings_transactions" ("user_id", "amount") values ($1, $2)')).toBe("insert savings_transactions");
    expect(queryLabel('update "travel_items" set "position" = case "id" when $1::integer then $2::integer end')).toBe("update travel_items");
    expect(queryLabel("begin")).toBe("begin");
    expect(queryLabel(undefined)).toBe("query");
  });

  it("百分位數照由小到大排好的值取：10 個查詢 1–10ms 的中位數是 5、p95 是 10", () => {
    const sorted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

    expect(percentile(sorted, 50)).toBe(5);
    expect(percentile(sorted, 95)).toBe(10);
    expect(percentile([], 50)).toBe(0);
    expect(summaryLine([30, 10, 20])).toBe("[db] 最近 3 個查詢 中位數 20ms p95 30ms 最久 30ms");
  });

  describe("訂閱 postgres 送出的診斷訊息", () => {
    afterEach(() => vi.restoreAllMocks());

    it(`超過 ${SLOW_QUERY_MS}ms 的查詢記一行，每 ${SUMMARY_EVERY} 個記一行摘要，內容沒有 SQL 的條件與參數`, () => {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      watchDatabaseTiming();
      const query = 'select "id" from "core_users" where "username" = $1';
      const publish = (context: object) => dc.channel("tracing:postgres:query:asyncEnd").publish({ query, parameters: ["alice@example.com"], ...context });

      publish({ queued: 0, sent: 100, complete: 450 });
      for (let i = 1; i < SUMMARY_EVERY; i++) publish({ queued: 0, sent: 0, complete: 2 });

      const lines = info.mock.calls.map(([line]) => String(line));
      expect(lines).toContain("[db] 慢查詢 select core_users 共 450ms 送出後 350ms");
      expect(lines).toContain(`[db] 最近 ${SUMMARY_EVERY} 個查詢 中位數 2ms p95 2ms 最久 350ms`);
      for (const line of lines) {
        expect(line).not.toContain("alice");
        expect(line).not.toContain("username");
      }
    });
  });
});
