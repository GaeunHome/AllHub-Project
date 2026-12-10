import { describe, expect, it } from "vitest";
import { estimateMinutes, extendStreak, liveStreak, parseDailyNew, type Streak } from "../rules";

const fresh: Streak = { days: 0, best: 0, last: null };

describe("連續天數：那一天至少複習一張就算，昨天沒做就歸零", () => {
  it("12/1、12/2、12/3 連著三天是 3 天", () => {
    const streak = ["2026-12-01", "2026-12-02", "2026-12-03"].reduce(extendStreak, fresh);

    expect(streak).toEqual({ days: 3, best: 3, last: "2026-12-03" });
  });

  it("跨月：11/30 接 12/1 也是連續", () => {
    expect(["2026-11-30", "2026-12-01"].reduce(extendStreak, fresh).days).toBe(2);
  });

  it("中間空一天從 1 重新算，最長紀錄留著", () => {
    expect(extendStreak({ days: 5, best: 7, last: "2026-12-01" }, "2026-12-03")).toEqual({ days: 1, best: 7, last: "2026-12-03" });
  });

  it("同一天再答不加天數；比最後一次還早的日子（別台裝置晚送的）不改", () => {
    const streak = { days: 4, best: 4, last: "2026-12-03" };

    expect(extendStreak(streak, "2026-12-03")).toEqual(streak);
    expect(extendStreak(streak, "2026-12-01")).toEqual(streak);
  });

  it("顯示時：最後一次是今天或昨天才算還在連續，前天就是 0", () => {
    const streak = { days: 6, best: 6, last: "2026-12-02" };

    expect(liveStreak(streak, "2026-12-02")).toBe(6);
    expect(liveStreak(streak, "2026-12-03")).toBe(6);
    expect(liveStreak(streak, "2026-12-04")).toBe(0);
  });
});

describe("每日新單字的選項", () => {
  it("只收 5、10、15（站長的決定）", () => {
    expect(["5", "10", "15", "7", "20", "", null].map(parseDailyNew)).toEqual([5, 10, 15, null, null, null, null]);
  });
});

describe("今日複習大約幾分鐘", () => {
  it("複習一張 8 秒、新單字 30 秒、文法一課 3 題大約 1 分鐘：18 張＋10 個＋3 課是 624 秒，約 10 分鐘", () => {
    expect(estimateMinutes(18, 10, 3)).toBe(10);
  });

  it("只剩文法 2 課是 2 分鐘；什麼都沒有是 0", () => {
    expect(estimateMinutes(0, 0, 2)).toBe(2);
    expect(estimateMinutes(0, 0, 0)).toBe(0);
  });
});
