import { describe, expect, it } from "vitest";
import type { ProgressRow, StudySummary } from "../../service/study";
import { courseView, todayView } from "../korean-view";

const summary = (overrides: Partial<StudySummary> = {}): StudySummary => ({ dueByDay: {}, days: [], learned: 0, dailyNew: 10, streak: { days: 0, best: 0, last: null }, ...overrides });

// 台北 12/3 星期四晚上 11 點半 UTC 是 15:30
const LATE_NIGHT = new Date("2026-12-03T15:30:00Z");
// 過了台北午夜 12/4 星期五凌晨 0 點半 UTC 是 16:30
const AFTER_MIDNIGHT = new Date("2026-12-03T16:30:00Z");

describe("今天的複習（快取外面用目前的台北日期挑）", () => {
  it("要複習的是到期日在今天以前（含今天）的張數，明天的不算", () => {
    const view = todayView(summary({ dueByDay: { "2026-12-01": 2, "2026-12-03": 5, "2026-12-04": 7 } }), 962, LATE_NIGHT);

    expect(view).toMatchObject({ today: "2026-12-03", due: 7, tomorrowDue: 14 });
  });

  it("過了台北午夜就換成 12/4：同一份快取，明天到期的也算進今天", () => {
    const view = todayView(summary({ dueByDay: { "2026-12-03": 5, "2026-12-04": 7 } }), 962, AFTER_MIDNIGHT);

    expect(view).toMatchObject({ today: "2026-12-04", due: 12 });
  });

  it("新單字是每日新單字扣掉今天已經學的：每天 10 個、今天學了 4 個還有 6 個", () => {
    const view = todayView(summary({ days: [{ day: "2026-12-03", reviews: 9, newCards: 4, lessons: 0 }] }), 962, LATE_NIGHT);

    expect(view.fresh).toBe(6);
  });

  it("昨天學的新單字不扣今天的量；詞庫只剩 3 個沒學過時只給 3 個", () => {
    expect(todayView(summary({ days: [{ day: "2026-12-02", reviews: 9, newCards: 10, lessons: 0 }] }), 962, LATE_NIGHT).fresh).toBe(10);
    expect(todayView(summary({ learned: 959 }), 962, LATE_NIGHT).fresh).toBe(3);
  });

  it("沒有要複習、今天的新單字也學完了才算今天複習完了", () => {
    const done = todayView(summary({ dailyNew: 5, days: [{ day: "2026-12-03", reviews: 20, newCards: 5, lessons: 0 }], dueByDay: { "2026-12-04": 3 } }), 962, LATE_NIGHT);

    expect(done).toMatchObject({ finished: true, due: 0, fresh: 0, tomorrowDue: 3 });
    expect(todayView(summary({ dueByDay: { "2026-12-03": 1 } }), 962, LATE_NIGHT).finished).toBe(false);
  });

  it("連續天數：最後一次是昨天還算，前天就是 0", () => {
    expect(todayView(summary({ streak: { days: 4, best: 9, last: "2026-12-02" } }), 962, LATE_NIGHT)).toMatchObject({ streak: 4, best: 9 });
    expect(todayView(summary({ streak: { days: 4, best: 9, last: "2026-12-02" } }), 962, new Date("2026-12-04T16:30:00Z")).streak).toBe(0);
  });

  it("這週的圓圈從星期一排到星期日，有複習的日子打勾，今天另外標", () => {
    const view = todayView(summary({ days: [{ day: "2026-12-01", reviews: 3, newCards: 0, lessons: 0 }, { day: "2026-11-30", reviews: 0, newCards: 0, lessons: 0 }] }), 962, LATE_NIGHT);

    expect(view.week.map((day) => day.key)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(view.week.filter((day) => day.done).map((day) => day.label)).toEqual(["二"]);
    expect(view.week.find((day) => day.today)?.label).toBe("四");
  });
});

describe("課程地圖（站長的決定：課不鎖順序，主色標建議的下一課）", () => {
  const stages = [
    { no: 1, title: "韓文字母", sub: "", lessons: [{ id: "letters-vowels", title: "基本母音" }, { id: "letters-consonants", title: "基本子音" }, { id: "letters-aspirated", title: "激音與硬音" }] },
    { no: 2, title: "收音與發音規則", sub: "", lessons: [{ id: "rule-finals", title: "代表音" }, { id: "rule-liaison", title: "連音", ko: "연음" }] },
  ];
  const row = (item: string, completedAt: string | null, bestScore = 90): ProgressRow => ({ item, bestScore, attempts: 1, completedAt });

  it("建議的下一課是照順序第一個還沒及格的：上過沒及格的也算還沒完成", () => {
    const view = courseView(stages, [row("lesson:letters-vowels", "2026-12-03T02:00:00Z"), row("lesson:letters-consonants", null, 60), row("lesson:rule-liaison", "2026-12-03T03:00:00Z")]);

    expect(view.next).toBe("letters-consonants");
    expect(view.stages.map((stage) => [stage.done, stage.total, stage.current])).toEqual([
      [1, 3, true],
      [1, 2, false],
    ]);
    expect(view.stages[1].lessons.map((lesson) => [lesson.label, lesson.done])).toEqual([
      ["代表音", false],
      ["연음 連音", true],
    ]);
  });

  it("文法課的膠囊只寫文法形式，報讀器念完整的名稱", () => {
    const grammar = [{ no: 3, title: "文法 1 級：基本句型", sub: "", lessons: [{ id: "grammar-ayo", title: "해요體", ko: "-아요/어요", stage: 3 }] }];
    const [lesson] = courseView(grammar, []).stages[0].lessons;

    expect([lesson.label, lesson.name]).toEqual(["-아요/어요", "-아요/어요 해요體"]);
  });

  it("第一段都完成了，建議第二段的第一課；全部完成就沒有建議", () => {
    const first = stages[0].lessons.map((lesson) => row(`lesson:${lesson.id}`, "2026-12-03T02:00:00Z"));
    const all = stages.flatMap((stage) => stage.lessons).map((lesson) => row(`lesson:${lesson.id}`, "2026-12-03T02:00:00Z"));

    expect(courseView(stages, first).next).toBe("rule-finals");
    expect(courseView(stages, all).next).toBeNull();
    expect(courseView(stages, all).stages.every((stage) => !stage.current)).toBe(true);
  });
});
