import { describe, expect, it } from "vitest";
import { EVERY_HOUR } from "../module";
import { longestGapHours, overdueNote } from "../cron-schedule";

const at = (iso: string) => new Date(iso);

describe("longestGapHours：照 vercel.json 排的 UTC 小時算兩次之間最長隔多久", () => {
  it("每天一條_24 小時", () => {
    expect(longestGapHours([16])).toBe(24);
  });

  it("每個小時各一條_1 小時", () => {
    expect(longestGapHours(EVERY_HOUR)).toBe(1);
  });

  it("一天兩條但不平均（提醒與倒數 UTC 23 點與 4 點）_取比較長的 19 小時，跨過午夜也算", () => {
    expect(longestGapHours([23, 4])).toBe(19);
  });
});

describe("overdueNote：超過平常的間隔加上寬限才算太久沒跑", () => {
  it("每天一次的排程_Hobby 只保證在那個小時內，晚將近一小時再加上一小時寬限都不算", () => {
    // 前一次 16:10 下一次最晚 16:59 差 24 小時 49 分 寬限到 26 小時
    expect(overdueNote(at("2026-11-04T16:10:00Z"), [16], at("2026-11-05T18:09:00Z"))).toBeNull();
  });

  it("每天一次的排程_超過 26 小時沒跑，寫出多久沒跑與平常多久一次", () => {
    expect(overdueNote(at("2026-11-04T16:10:00Z"), [16], at("2026-11-05T18:20:00Z"))).toBe("已經 26 小時沒有執行，平常每天一次");
  });

  it("每小時一次的排程_只漏一次不算，連續漏兩次（超過 3 小時）才算", () => {
    expect(overdueNote(at("2026-11-05T10:00:00Z"), EVERY_HOUR, at("2026-11-05T12:59:00Z"))).toBeNull();
    expect(overdueNote(at("2026-11-05T10:00:00Z"), EVERY_HOUR, at("2026-11-05T13:01:00Z"))).toBe("已經 3 小時沒有執行，平常每小時一次");
  });

  it("一天兩次的排程照比較長的間隔算（19 小時加寬限是 21 小時），中午那次漏掉時才算", () => {
    expect(overdueNote(at("2026-11-04T23:05:00Z"), [23, 4], at("2026-11-05T19:55:00Z"))).toBeNull();
    expect(overdueNote(at("2026-11-04T23:05:00Z"), [23, 4], at("2026-11-05T20:10:00Z"))).toBe("已經 21 小時沒有執行，平常一天兩次");
  });

  it("超過兩天沒跑_改用天數寫", () => {
    expect(overdueNote(at("2026-11-02T16:10:00Z"), [16], at("2026-11-05T18:20:00Z"))).toBe("已經 3 天沒有執行，平常每天一次");
  });

  it("只能手動跑的排程（vercel.json 沒排）多久沒跑都不算", () => {
    expect(overdueNote(at("2026-01-01T00:00:00Z"), [], at("2026-11-05T00:00:00Z"))).toBeNull();
  });
});
