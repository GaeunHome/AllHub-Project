import { describe, expect, it } from "vitest";
import { pauseClock, remainingMs } from "../../../../lib/topik-rules";
import { startWritingMock, usedMs, writingMockProgress } from "../writing-mock-state";

// 模擬寫作 53 加 54 一起寫 50 分鐘 離開這一頁時暫停計時 交卷時存字數 規則見韓文學習的 CLAUDE.md

const MINUTE = 60_000;
const T0 = Date.parse("2026-12-11T10:00:00Z");
const AT = "2026-12-11T10:50:00.000Z";
const PAIR = { seed: 7, chart: "w53-001", essay: "w54-001" };

describe("模擬寫作的開始與繼續寫", () => {
  it("開始新的一份：兩題都還沒寫，一共 50 分鐘", () => {
    const session = startWritingMock(PAIR, null, T0);

    expect(session).toMatchObject({ ...PAIR, texts: { chart: "", essay: "" } });
    expect(remainingMs(session.clock, T0)).toBe(50 * MINUTE);
  });

  it("回來繼續寫：寫的字留著，離開的那段時間不算；交卷時用了多久也不算離開的時間", () => {
    const started = startWritingMock(PAIR, null, T0);
    const stored = { ...started, texts: { chart: "인주시", essay: "" }, clock: pauseClock(started.clock, T0 + 10 * MINUTE) };
    const back = T0 + 3 * 60 * MINUTE;

    const resumed = startWritingMock(PAIR, stored, back);

    expect(resumed.texts).toEqual({ chart: "인주시", essay: "" });
    expect(remainingMs(resumed.clock, back + 5 * MINUTE)).toBe(35 * MINUTE);
    expect(usedMs(resumed.clock, back + 5 * MINUTE)).toBe(15 * MINUTE);
  });
});

describe("交卷時存的字數", () => {
  it("兩題各存模擬寫作 write:mock:<題目> 與題型練習 write:<題目>:len，都是字數除以 10、最多 100，時間一樣", () => {
    // 段落開頭空一格 所以 249 個字是 250 格 1499 個字是 1500 格
    const entries = writingMockProgress({ chart: "w53-001", essay: "w54-001" }, { chart: "가".repeat(249), essay: "가".repeat(1499) }, new Date(AT));

    expect(entries).toHaveLength(4);
    expect(entries).toEqual(
      expect.arrayContaining([
        { item: "write:mock:w53-001", score: 25, at: AT },
        { item: "write:w53-001:len", score: 25, at: AT },
        { item: "write:mock:w54-001", score: 100, at: AT },
        { item: "write:w54-001:len", score: 100, at: AT },
      ]),
    );
  });
});
