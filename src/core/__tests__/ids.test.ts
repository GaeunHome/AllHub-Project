import { describe, expect, it } from "vitest";
import { isSerialId, parseSerialId } from "../ids";

describe("parseSerialId 與 isSerialId（網址與表單送來的資料 id）", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    [" 7 ", 7],
    ["2147483647", 2_147_483_647],
  ])("%j_是 %i", (raw, expected) => {
    expect(parseSerialId(raw)).toBe(expected);
  });

  it.each(["", "0", "-1", "1.5", "1e3", "0x10", "007", "abc", "2147483648", "99999999999999999999"])("%j_不是資料 id", (raw) => {
    expect(parseSerialId(raw)).toBeNull();
  });

  it("非字串_不是資料 id", () => {
    expect(parseSerialId(12)).toBeNull();
    expect(parseSerialId(null)).toBeNull();
  });

  it("超過資料庫 integer 範圍的數字_不是資料 id（查詢時資料庫會丟錯，不能變成「失敗（詳見伺服器 log）」）", () => {
    expect(isSerialId(1)).toBe(true);
    expect(isSerialId(2_147_483_647)).toBe(true);
    expect(isSerialId(2_147_483_648)).toBe(false);
    expect(isSerialId(0)).toBe(false);
    expect(isSerialId(1.5)).toBe(false);
    expect(isSerialId(Number.NaN)).toBe(false);
  });
});
