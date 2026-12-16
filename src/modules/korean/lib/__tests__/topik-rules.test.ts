import { describe, expect, it, onTestFinished, vi } from "vitest";
import { newMiniSeed, parseMiniSeed } from "../topik";
import {
  TOPIK_POINTS,
  drawMini,
  evenPoints,
  findTopikType,
  formatClock,
  isTimeUp,
  parseTopikItem,
  pauseClock,
  practiceRound,
  remainingMs,
  resumeClock,
  scoreSheet,
  startClock,
  topikLevel,
  typeOfNumber,
  type BankSet,
  type SheetQuestion,
  type TopikTypeId,
} from "../topik-rules";

// TOPIK I 的算法 聽力與閱讀各 100 分 總分 80 分以上 1 級 140 分以上 2 級
// 每題的配分照第 52 回與第 60 回的正解與配分表 兩回一樣

const MINUTE = 60_000;

/** 正式考卷的 70 題 題型照題號 配分照配分表 答案都是 1 */
const FULL: SheetQuestion[] = TOPIK_POINTS.map((points, i) => ({ id: `q${i + 1}`, type: typeOfNumber(i + 1)!.id, points, answer: 1 }));
const answered = (numbers: number[]) => Object.fromEntries(numbers.map((no) => [`q${no}`, 1]));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("配分照 TOPIK I 的配分表", () => {
  it("聽力 1、2 題各 4 分，3、4 題各 3 分，看圖的 15、16 題各 4 分，17–21 題各 3 分，最後一題 4 分", () => {
    expect(TOPIK_POINTS.slice(0, 4)).toEqual([4, 4, 3, 3]);
    expect(TOPIK_POINTS.slice(14, 16)).toEqual([4, 4]);
    expect(TOPIK_POINTS.slice(16, 21)).toEqual([3, 3, 3, 3, 3]);
    expect(TOPIK_POINTS[29]).toBe(4);
  });

  it("閱讀 31–36 題各 2 分，37、38 題各 3 分，最後五題 66–70 各 3 分", () => {
    expect(TOPIK_POINTS.slice(30, 36)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(TOPIK_POINTS.slice(36, 38)).toEqual([3, 3]);
    expect(TOPIK_POINTS.slice(65, 70)).toEqual([3, 3, 3, 3, 3]);
  });

  it("聽力 30 題、閱讀 40 題，各加起來 100 分", () => {
    expect(TOPIK_POINTS).toHaveLength(70);
    expect(TOPIK_POINTS.slice(0, 30).reduce((a, b) => a + b, 0)).toBe(100);
    expect(TOPIK_POINTS.slice(30).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("題號對到題型：第 7 題是在哪裡、第 15 題是看圖、第 25 題是長對話、第 40 題是與內容不相符、第 49 題是長文", () => {
    expect([7, 15, 25, 40, 49].map((no) => typeOfNumber(no)?.id)).toEqual(["listen-place", "listen-picture", "listen-long", "read-notice", "read-long"]);
    expect(typeOfNumber(71)).toBeUndefined();
  });

  it("聽力 8 種題型、閱讀 6 種題型（站長的決定：加上看圖題）", () => {
    expect(["listen-reply", "listen-next", "listen-place", "listen-topic", "listen-picture", "listen-match", "listen-main", "listen-long"].every((id) => findTopikType(id)?.section === "listen")).toBe(true);
    expect(["read-topic", "read-blank", "read-notice", "read-match", "read-main", "read-long"].every((id) => findTopikType(id)?.section === "read")).toBe(true);
  });

  it("題數不是正式考卷的卷子平均分配，除不盡的多 1 分給後面的題目：9 題是 8 題 11 分加 1 題 12 分，7 題是 5 題 14 分加 2 題 15 分", () => {
    expect(evenPoints(9)).toEqual([11, 11, 11, 11, 11, 11, 11, 11, 12]);
    expect(evenPoints(7)).toEqual([14, 14, 14, 14, 14, 15, 15]);
    expect(evenPoints(10)).toEqual(Array(10).fill(10));
  });
});

describe("成績與級數（照配分表手算）", () => {
  it("全對是聽力 100、閱讀 100、總分 200，2 級；全部沒答是 0 分、未達 1 級", () => {
    expect(scoreSheet(FULL, answered(range(1, 70)))).toMatchObject({ listen: 100, read: 100, total: 200, level: 2, wrong: [] });
    expect(scoreSheet(FULL, {})).toMatchObject({ listen: 0, read: 0, total: 0, level: 0 });
  });

  it("聽力答對 1–10 題（4+4+3+3+4+3+3+3+3+4＝34）、閱讀答對 31–40 題（2×6+3+3+2+3＝23），總分 57 未達 1 級", () => {
    expect(scoreSheet(FULL, answered([...range(1, 10), ...range(31, 40)]))).toMatchObject({ listen: 34, read: 23, total: 57, level: 0 });
  });

  it("聽力全對、閱讀全錯是 100 分，1 級；再答對閱讀 31–45 題是 137 分還是 1 級，答到 46 題剛好 140 分，2 級", () => {
    expect(scoreSheet(FULL, answered(range(1, 30)))).toMatchObject({ total: 100, level: 1 });
    // 31–36 各 2 37 38 各 3 39 是 2 40–43 各 3 44 是 2 45 46 各 3
    expect(scoreSheet(FULL, answered([...range(1, 30), ...range(31, 45)]))).toMatchObject({ listen: 100, read: 37, total: 137, level: 1 });
    expect(scoreSheet(FULL, answered([...range(1, 30), ...range(31, 46)]))).toMatchObject({ listen: 100, read: 40, total: 140, level: 2 });
  });

  it("門檻：79 分未達、80 分 1 級、139 分 1 級、140 分 2 級", () => {
    expect([79, 80, 139, 140, 200].map(topikLevel)).toEqual([0, 1, 1, 2, 2]);
  });

  it("選錯的與沒答的都算錯題；各題型答對幾題照題型的順序列", () => {
    const score = scoreSheet(FULL.slice(0, 10), { ...answered([1, 2, 3, 7, 8]), q4: 2 });

    expect(score.wrong).toEqual(["q4", "q5", "q6", "q9", "q10"]);
    expect(score.byType).toEqual([
      { type: "listen-reply", right: 3, total: 4 },
      { type: "listen-next", right: 0, total: 2 },
      { type: "listen-place", right: 2, total: 4 },
    ]);
  });
});

describe("模擬考的倒數（時間用參數傳進來）", () => {
  const T0 = Date.parse("2026-12-04T10:00:00Z");

  it("100 分鐘的考試開始 30 分鐘後剩 70 分鐘，到 100 分鐘時間到", () => {
    const clock = startClock(100 * MINUTE, T0);

    expect(remainingMs(clock, T0 + 30 * MINUTE)).toBe(70 * MINUTE);
    expect(isTimeUp(clock, T0 + 100 * MINUTE - 1)).toBe(false);
    expect(isTimeUp(clock, T0 + 100 * MINUTE)).toBe(true);
    expect(remainingMs(clock, T0 + 200 * MINUTE)).toBe(0);
  });

  it("離開頁面時暫停：考了 10 分鐘離開，隔天回來還剩 90 分鐘，再考 5 分鐘剩 85 分鐘", () => {
    const paused = pauseClock(startClock(100 * MINUTE, T0), T0 + 10 * MINUTE);
    const back = T0 + 24 * 60 * MINUTE;

    expect(remainingMs(paused, back)).toBe(90 * MINUTE);
    expect(remainingMs(resumeClock(paused, back), back + 5 * MINUTE)).toBe(85 * MINUTE);
  });

  it("裝置的時鐘往回調也不會多出時間", () => {
    expect(remainingMs(startClock(25 * MINUTE, T0), T0 - 60 * MINUTE)).toBe(25 * MINUTE);
  });

  it("剩下的時間無條件進位到秒，一小時以上寫時分秒：100 分鐘 1:40:00、28 分 14.2 秒 28:15、0 秒 00:00", () => {
    expect(formatClock(100 * MINUTE)).toBe("1:40:00");
    expect(formatClock(28 * MINUTE + 14_200)).toBe("28:15");
    expect(formatClock(0)).toBe("00:00");
  });
});

describe("進度表的 item id", () => {
  it("題型練習 topik:<題型>、模擬考每題 topik:<卷>:<題目>、最高分 topik:<卷>:best-listen", () => {
    expect(parseTopikItem("topik:listen-place")).toEqual({ kind: "type", type: "listen-place" });
    expect(parseTopikItem("topik:demo-01:listen-long-001a")).toEqual({ kind: "answer", paper: "demo-01", question: "listen-long-001a" });
    expect(parseTopikItem("topik:mini:read-blank-002")).toEqual({ kind: "answer", paper: "mini", question: "read-blank-002" });
    expect(parseTopikItem("topik:full-01:best-read")).toEqual({ kind: "best", paper: "full-01", section: "read" });
  });

  it("不認得的題型、卷子與格式不對的 id 都不是", () => {
    expect(["topik:listen-song", "topik:exam-01:listen-place-001", "topik:demo-01:x", "lesson:letters-vowels", "topik:demo-01:listen-place-001:extra"].map(parseTopikItem)).toEqual([null, null, null, null, null]);
  });
});

/** 每個題型 n 組 長對話與長文一組兩題 */
function bank(perType: number, only?: TopikTypeId[]): BankSet[] {
  const types: TopikTypeId[] = only ?? ["listen-reply", "listen-next", "listen-place", "listen-topic", "listen-picture", "listen-match", "listen-main", "listen-long", "read-topic", "read-blank", "read-notice", "read-match", "read-main", "read-long"];
  return types.flatMap((type) =>
    Array.from({ length: perType }, (_, i) => {
      const id = `${type}-${String(i + 1).padStart(3, "0")}`;
      return { id, type, questions: findTopikType(type)!.perSet === 2 ? [`${id}a`, `${id}b`] : [id] };
    }),
  );
}

const typeOf = (question: string) => question.replace(/-\d{3}[ab]?$/, "");

describe("迷你模擬考：聽力 10 題、閱讀 10 題，照正式考卷的比例從題庫抽", () => {
  it("題庫夠的時候：聽力 1–4 一題、17–21 兩題、長對話一組兩題，閱讀填空兩題、長文兩組四題", () => {
    const ids = drawMini(bank(5), 42)!;
    const count = (type: string) => ids.filter((id) => typeOf(id) === type).length;

    expect(ids).toHaveLength(20);
    expect([count("listen-reply"), count("listen-match"), count("listen-long"), count("read-blank"), count("read-long")]).toEqual([1, 2, 2, 2, 4]);
  });

  it("照考卷的題型順序排，聽力在前；長對話與長文同一組的兩題接在一起", () => {
    const ids = drawMini(bank(5), 7)!;
    const order = ["listen-reply", "listen-next", "listen-place", "listen-topic", "listen-picture", "listen-match", "listen-main", "listen-long", "read-topic", "read-blank", "read-notice", "read-match", "read-main", "read-long"];
    const positions = ids.map((id) => order.indexOf(typeOf(id)));

    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    for (const [i, id] of ids.entries()) if (id.endsWith("a")) expect(ids[i + 1]).toBe(id.replace(/a$/, "b"));
  });

  it("同一個種子抽到同一份（重新整理或回來繼續時一樣），換種子會換題目", () => {
    expect(drawMini(bank(5), 1234)).toEqual(drawMini(bank(5), 1234));
    expect(new Set([1, 2, 3, 4, 5].map((seed) => drawMini(bank(5), seed)!.join())).size).toBeGreaterThan(1);
  });

  it("某個題型不夠時由同一科的其他題目補；整科湊不到 10 題時抽不出來", () => {
    const thin = bank(3).filter((set) => set.type !== "listen-reply");

    expect(drawMini(thin, 9)!.filter((id) => id.startsWith("listen-"))).toHaveLength(10);
    expect(drawMini(bank(1, ["listen-reply", "listen-next", "read-topic"]), 9)).toBeNull();
  });
});

describe("題型練習的一輪", () => {
  it("最多 10 題，長文同一組的兩題不拆開", () => {
    const ids = practiceRound(bank(8, ["read-long"]), () => 0.3);

    expect(ids).toHaveLength(10);
    for (const [i, id] of ids.entries()) if (id.endsWith("a")) expect(ids[i + 1]).toBe(id.replace(/a$/, "b"));
  });
});

describe("迷你模擬考的種子", () => {
  // CodeQL 的 js/insecure-randomness 把 Math.random 當成不安全 種子改用 Web Crypto 的亂數
  it("預設的種子不用 Math.random，而且是網址收得下的種子", () => {
    const random = vi.spyOn(Math, "random");
    onTestFinished(() => random.mockRestore());

    const seed = newMiniSeed();

    expect(random).not.toHaveBeenCalled();
    expect(parseMiniSeed(String(seed))).toBe(seed);
  });
});

