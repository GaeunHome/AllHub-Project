import { describe, expect, it, vi } from "vitest";
import { createLogCapture, wrapConsole, WRITES_PER_MINUTE } from "../capture";
import type { LogEntry } from "../entry";

/** 假的 console 記下印了什麼 */
function fakeConsole() {
  const printed: Array<[string, unknown[]]> = [];
  const target = {
    error: (...args: unknown[]) => void printed.push(["error", args]),
    warn: (...args: unknown[]) => void printed.push(["warn", args]),
  };
  return { target, printed };
}

/** 排進去的寫入先收著 測試自己決定什麼時候跑 */
function setup(write: (entry: LogEntry) => Promise<void> = async () => {}, now = () => 0) {
  const { target, printed } = fakeConsole();
  const queued: Array<() => Promise<void>> = [];
  const writer = vi.fn(write);
  // 寫不進去時印到包過的 target 才看得出 [logs] 那一行不會再寫
  wrapConsole(target, createLogCapture({ write: writer, schedule: (task) => void queued.push(task), now, report: (...args) => target.error(...args) }));
  const flush = async () => {
    for (const task of queued.splice(0)) await task();
  };
  return { target, printed, writer, flush };
}

describe("wrapConsole：照樣印出，[模組] 開頭的錯誤與警告另外存一份", () => {
  it("包一層之後照原樣印出（參數不變），再排一次寫入", async () => {
    const { target, printed, writer, flush } = setup();
    const error = new TypeError("fetch failed");

    target.error("[zzz] 讀取即時便箋失敗", 12, error);
    target.warn("[weather] 天氣預報少了欄位", "records.location");
    await flush();

    expect(printed).toEqual([
      ["error", ["[zzz] 讀取即時便箋失敗", 12, error]],
      ["warn", ["[weather] 天氣預報少了欄位", "records.location"]],
    ]);
    expect(writer.mock.calls.map(([entry]) => entry)).toEqual([
      { level: "error", scope: "zzz", message: "讀取即時便箋失敗 12 TypeError" },
      { level: "warn", scope: "weather", message: "天氣預報少了欄位 records.location" },
    ]);
  });

  it("沒有前綴的照樣印，但不寫", async () => {
    const { target, printed, writer, flush } = setup();

    target.error("Error: unhandled");
    await flush();

    expect(printed).toHaveLength(1);
    expect(writer).not.toHaveBeenCalled();
  });

  it("寫不進資料庫：不丟錯（不影響原本的程式），印一行 [logs] 的錯誤種類，這一行不再寫，不會無限重試", async () => {
    const { target, printed, writer, flush } = setup(() => Promise.reject(new DOMException("timeout", "TimeoutError")));

    target.error("[starrail] 讀取躍遷紀錄失敗", 3);
    await expect(flush()).resolves.toBeUndefined();
    await flush();

    expect(writer).toHaveBeenCalledTimes(1);
    expect(printed.map(([level, args]) => [level, args[0], args.at(-1)])).toEqual([
      ["error", "[starrail] 讀取躍遷紀錄失敗", 3],
      ["error", "[logs] 寫入錯誤與警告紀錄失敗", "TimeoutError"],
    ]);
  });

  it(`每個伺服器實例每分鐘最多寫 ${WRITES_PER_MINUTE} 次，多的照樣印但不寫；下一分鐘重新算`, async () => {
    let clock = 0;
    const { target, printed, writer, flush } = setup(async () => {}, () => clock);

    for (let i = 0; i < WRITES_PER_MINUTE + 5; i++) target.warn("[youtube] 頻道少了欄位", i);
    await flush();
    expect(printed).toHaveLength(WRITES_PER_MINUTE + 5);
    expect(writer).toHaveBeenCalledTimes(WRITES_PER_MINUTE);

    clock = 60_000;
    target.warn("[youtube] 頻道少了欄位", "next");
    await flush();
    expect(writer).toHaveBeenCalledTimes(WRITES_PER_MINUTE + 1);
  });
});
