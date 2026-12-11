import { describe, expect, it } from "vitest";
import type { ProgressRow } from "../../service/study";
import { defaultPrompt, latestMock, latestOfType, latestWriting, nextPrompt, practicePrompt, writingRecords } from "../writing-view";

const row = (item: string, bestScore: number, updatedAt: string): ProgressRow => ({ item, bestScore, attempts: 1, completedAt: updatedAt, updatedAt });
const DEC_9 = "2026-12-09T02:00:00.000Z";
const DEC_10 = "2026-12-10T02:00:00.000Z";
const IDS = ["w53-001", "w53-002", "w53-003"];

describe("寫作的進度怎麼顯示", () => {
  it("每題最近一次的自評，帶上最近一次交卷的字數（除以 10 存的）；別的進度列不算", () => {
    const records = writingRecords([row("write:w53-001", 50, DEC_9), row("write:w53-001:len", 27, DEC_9), row("write:w51-002", 100, DEC_10), row("lesson:grammar-이다", 100, DEC_10), row("write:mock:w53-001", 26, DEC_9)]);

    expect([...records.keys()]).toEqual(["w53-001", "w51-002"]);
    expect(records.get("w53-001")).toEqual({ score: 50, at: DEC_9, attempts: 1, length: 27 });
    expect(records.get("w51-002")?.length).toBeNull();
  });

  it("題型卡片寫的是那一型最近一次練的", () => {
    const records = writingRecords([row("write:w53-001", 50, DEC_10), row("write:w53-002", 100, DEC_9), row("write:w54-001", 0, DEC_10)]);

    expect(latestOfType(records, 53)).toMatchObject({ prompt: "w53-001", score: 50 });
    expect(latestOfType(records, 52)).toBeNull();
  });

  it("打開題型練習時先出照順序第一題還沒寫過的", () => {
    expect(defaultPrompt(IDS, writingRecords([row("write:w53-001", 50, DEC_9)]))).toBe("w53-002");
    expect(defaultPrompt(IDS, new Map())).toBe("w53-001");
  });

  it("都寫過了就是最久沒寫的那一題", () => {
    const records = writingRecords([row("write:w53-001", 50, DEC_10), row("write:w53-002", 50, DEC_9), row("write:w53-003", 50, DEC_10)]);

    expect(defaultPrompt(IDS, records)).toBe("w53-002");
  });

  it("網址指定了認得的題目就出那一題，不用導向", () => {
    expect(practicePrompt(IDS, "w53-003", new Map())).toEqual({ id: "w53-003", redirect: false });
  });

  it("沒指定或不認得時導到帶著題目的網址：自評存檔後重新整理也還是同一題，交卷的畫面不會被換掉", () => {
    const records = writingRecords([row("write:w53-001", 50, DEC_9)]);

    expect(practicePrompt(IDS, undefined, records)).toEqual({ id: "w53-002", redirect: true });
    expect(practicePrompt(IDS, "w53-999", records)).toEqual({ id: "w53-002", redirect: true });
    expect(practicePrompt(IDS, ["w53-001", "w53-003"], records)).toEqual({ id: "w53-002", redirect: true });
    expect(practicePrompt([], undefined, records)).toBeNull();
  });

  it("下一題照順序，最後一題接回第一題；只有一題時沒有下一題", () => {
    expect(nextPrompt(IDS, "w53-002")).toBe("w53-003");
    expect(nextPrompt(IDS, "w53-003")).toBe("w53-001");
    expect(nextPrompt(["w53-001"], "w53-001")).toBeNull();
  });

  it("最近一次模擬寫作是時間最晚的那一次交卷，53 與 54 各一題", () => {
    const mock = latestMock([row("write:mock:w53-001", 27, DEC_9), row("write:mock:w54-001", 61, DEC_9), row("write:mock:w53-002", 25, DEC_10), row("write:mock:w54-003", 66, DEC_10), row("write:w53-002", 50, DEC_10)]);

    expect(mock).toEqual({
      at: DEC_10,
      parts: [
        { prompt: "w53-002", length: 25 },
        { prompt: "w54-003", length: 66 },
      ],
    });
    expect(latestMock([row("write:w53-002", 50, DEC_10)])).toBeNull();
  });

  it("學習首頁的寫作卡片寫最近一次自評的那一題；字數與模擬寫作的列不算", () => {
    expect(latestWriting([row("write:w51-001", 100, DEC_9), row("write:w54-002", 50, DEC_10), row("write:mock:w53-001", 27, "2026-12-11T02:00:00.000Z")])).toEqual({ prompt: "w54-002", score: 50, at: DEC_10 });
    expect(latestWriting([])).toBeNull();
  });
});
