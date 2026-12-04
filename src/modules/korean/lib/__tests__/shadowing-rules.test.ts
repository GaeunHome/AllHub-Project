import { describe, expect, it } from "vitest";
import { compareSpoken, shadowScore, todaysShadowSet } from "../shadowing-rules";

const SETS = ["set-01", "set-02", "set-03"];
// 台北 12/9 上午 10 點與 12/10 上午 10 點
const DEC_9 = "2026-12-09T02:00:00Z";
const DEC_10 = "2026-12-10T02:00:00Z";
const done = (id: string, completedAt: string | null) => ({ item: `shadow:${id}`, completedAt });

describe("今天的跟讀（伺服器與畫面用同一個純函式）", () => {
  it("還沒練過時是第一組", () => {
    expect(todaysShadowSet(SETS, [], "2026-12-10")).toBe("set-01");
  });

  it("照順序第一組在今天以前還沒練完的：第一組昨天練完了，今天是第二組", () => {
    expect(todaysShadowSet(SETS, [done("set-01", DEC_9)], "2026-12-10")).toBe("set-02");
  });

  it("今天練完了也不換：一整天都是同一組，明天才換下一組", () => {
    const progress = [done("set-01", DEC_9), done("set-02", DEC_10)];

    expect(todaysShadowSet(SETS, progress, "2026-12-10")).toBe("set-02");
    expect(todaysShadowSet(SETS, progress, "2026-12-11")).toBe("set-03");
  });

  it("練完的時間照台北日期算：UTC 12/9 晚上 8 點是台北 12/10 凌晨，算今天練的", () => {
    expect(todaysShadowSet(SETS, [done("set-01", "2026-12-09T20:00:00Z")], "2026-12-10")).toBe("set-01");
  });

  it("跳著練的不算前面那組：第二組練完了、第一組還沒，今天是第一組", () => {
    expect(todaysShadowSet(SETS, [done("set-02", DEC_9)], "2026-12-10")).toBe("set-01");
  });

  it("每組都練過了照日期一天換一組，從 12/7 的第一組輪起，三組三天一輪", () => {
    const all = SETS.map((id) => done(id, "2026-12-01T02:00:00Z"));

    expect(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-06"].map((day) => todaysShadowSet(SETS, all, day))).toEqual(["set-01", "set-02", "set-03", "set-01", "set-03"]);
  });

  it("沒有任何一組時是 null", () => {
    expect(todaysShadowSet([], [], "2026-12-10")).toBeNull();
  });
});

describe("一組的分數：每句自評（再練一次 0、差不多 50、很像 100）的平均", () => {
  it("很像、差不多、再練一次各一句是 50；兩句很像一句差不多是 83", () => {
    expect(shadowScore([100, 50, 0])).toBe(50);
    expect(shadowScore([100, 100, 50])).toBe(83);
  });

  it("全部很像是 100、全部再練一次是 0", () => {
    expect(shadowScore([100, 100, 100, 100, 100, 100, 100])).toBe(100);
    expect(shadowScore([0, 0, 0, 0, 0, 0])).toBe(0);
  });
});

describe("語音辨識的結果跟原句比（照韓文字母拆開比，規劃的〈語音辨識評分〉）", () => {
  it("少念一個字：한국어를 只聽到 한국어，標出 를", () => {
    const result = compareSpoken("한국어를 공부해요.", "한국어 공부해요");

    expect(result.missed).toEqual(["를"]);
    expect(result.parts).toEqual([
      { text: "한국어", miss: false },
      { text: "를", miss: true },
      { text: " 공부해요.", miss: false },
    ]);
  });

  it("全部念對：空白與標點不一樣也算對", () => {
    expect(compareSpoken("저는 학생이에요.", "저는 학생 이에요").missed).toEqual([]);
  });

  it("母音念錯的字也標出來：저 聽成 조", () => {
    expect(compareSpoken("저는 학생이에요.", "조는 학생이에요").missed).toEqual(["저"]);
  });

  it("什麼都沒聽到時每個字都標出來", () => {
    expect(compareSpoken("방 있어요?", "").missed).toEqual(["방", "있", "어", "요"]);
  });
});
