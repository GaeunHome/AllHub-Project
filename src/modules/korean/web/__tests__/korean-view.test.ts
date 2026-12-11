import { describe, expect, it } from "vitest";
import type { ProgressRow, StudySummary } from "../../service/study";
import { grammarCardId, type GrammarCard } from "../../lib/grammar-review";
import { VOCAB_TOTAL } from "../../lib/vocab-index";
import { courseView, shadowView, todayView } from "../korean-view";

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

  it("A 級 962 個都學過的人照樣有今天的新單字（接著學 B 級、C 級），「再學 5 個」也還在", () => {
    const view = todayView(summary({ learned: 962 }), VOCAB_TOTAL, LATE_NIGHT);

    expect(VOCAB_TOTAL).toBe(962 + 2067 + 2827);
    expect(view).toMatchObject({ fresh: 10, extraNew: 5 });
  });

  it("文法複習：今天到期的課另外列出，一課約 1 分鐘加進大約幾分鐘（18 張＋10 個＋3 課約 10 分鐘）", () => {
    const grammar = ["grammar-a", "grammar-b", "grammar-c"].map((id): GrammarCard => ({ card: grammarCardId(id), state: 1, step: 0, intervalDays: 1, ease: 2500, reps: 0, lapses: 0, dueAt: "2026-12-02T01:00:00.000Z", lastReviewedAt: null }));

    const view = todayView(summary({ dueByDay: { "2026-12-03": 18 } }), 962, LATE_NIGHT, grammar);

    expect(view).toMatchObject({ due: 18, fresh: 10, grammar: ["grammar-a", "grammar-b", "grammar-c"], minutes: 10 });
  });

  it("單字做完了、文法還沒：單字照樣算今天複習完了，文法另外寫", () => {
    const grammar: GrammarCard[] = [{ card: grammarCardId("grammar-a"), state: 1, step: 0, intervalDays: 1, ease: 2500, reps: 0, lapses: 0, dueAt: "2026-12-02T01:00:00.000Z", lastReviewedAt: null }];

    const view = todayView(summary({ dailyNew: 5, days: [{ day: "2026-12-03", reviews: 20, newCards: 5, lessons: 0 }] }), 962, LATE_NIGHT, grammar);

    expect(view).toMatchObject({ finished: true, grammar: ["grammar-a"], minutes: 1 });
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
  const row = (item: string, completedAt: string | null, bestScore = 90): ProgressRow => ({ item, bestScore, attempts: 1, completedAt, updatedAt: completedAt ?? "2026-12-03T02:00:00Z" });

  it("建議的下一課是照順序第一個還沒及格的：上過沒及格的也算還沒完成", () => {
    const view = courseView(stages, [row("lesson:letters-vowels", "2026-12-03T02:00:00Z"), row("lesson:letters-consonants", null, 60), row("lesson:rule-liaison", "2026-12-03T03:00:00Z")]);

    expect(view.next).toBe("letters-consonants");
    expect(view.stages.map((stage) => [stage.done, stage.total, stage.current])).toEqual([
      [1, 3, true],
      [1, 2, false],
    ]);
    expect(view.stages[1].lessons.map((lesson) => [lesson.ko, lesson.title, lesson.done])).toEqual([
      [null, "代表音", false],
      ["연음", "連音", true],
    ]);
  });

  it("每一課分開給韓文形式與中文（站長選的目錄樣稿：韓文用明朝體、中文接在後面），報讀器念完整的名稱", () => {
    const grammar = [{ no: 3, title: "文法 1 級：基本句型", sub: "", lessons: [{ id: "grammar-ayo", title: "해요體", ko: "-아요/어요" }] }];
    const [lesson] = courseView(grammar, []).stages[0].lessons;

    expect([lesson.ko, lesson.title, lesson.name]).toEqual(["-아요/어요", "해요體", "-아요/어요 해요體"]);
  });

  it("第一段都完成了，建議第二段的第一課；全部完成就沒有建議", () => {
    const first = stages[0].lessons.map((lesson) => row(`lesson:${lesson.id}`, "2026-12-03T02:00:00Z"));
    const all = stages.flatMap((stage) => stage.lessons).map((lesson) => row(`lesson:${lesson.id}`, "2026-12-03T02:00:00Z"));

    expect(courseView(stages, first).next).toBe("rule-finals");
    expect(courseView(stages, all).next).toBeNull();
    expect(courseView(stages, all).stages.every((stage) => !stage.current)).toBe(true);
  });
});

describe("今天的跟讀（學習首頁的卡片，快取外面用目前的台北日期挑）", () => {
  const sets = [
    { id: "set-01", title: "自我介紹", sentences: [{ ko: "저는 대학생입니다.", zh: "我是大學生。" }] },
    { id: "set-02", title: "這是什麼", sentences: [{ ko: "이게 뭐예요?", zh: "這是什麼？" }] },
  ];
  const practiced = (id: string, completedAt: string, updatedAt = completedAt, bestScore = 50): ProgressRow => ({ item: `shadow:${id}`, bestScore, attempts: 1, completedAt, updatedAt });

  it("還沒練過：今天是第一組，卡片寫第一句與中文", () => {
    const view = shadowView(sets, [], LATE_NIGHT);

    expect(view.today).toEqual({ id: "set-01", no: 1, title: "自我介紹", ko: "저는 대학생입니다.", zh: "我是大學生。", count: 1 });
    expect(view.practicedToday).toBe(false);
  });

  it("今天練完了：還是同一組，標今天練過了，那一組打勾", () => {
    const view = shadowView(sets, [practiced("set-01", "2026-12-03T14:00:00Z")], LATE_NIGHT);

    expect(view.today?.id).toBe("set-01");
    expect(view.practicedToday).toBe(true);
    expect(view.sets.map((set) => [set.no, set.done, set.today])).toEqual([
      [1, true, true],
      [2, false, false],
    ]);
  });

  it("過了台北午夜換下一組，昨天練的那組不算今天練過", () => {
    const view = shadowView(sets, [practiced("set-01", "2026-12-03T14:00:00Z")], AFTER_MIDNIGHT);

    expect(view.today?.id).toBe("set-02");
    expect(view.practicedToday).toBe(false);
  });

  it("都練過以後照日期輪流（12/3 比起點 12/7 早 4 天，兩組輪到第一組）；最後一次練是今天就算今天練過", () => {
    const all = [practiced("set-01", "2026-11-20T02:00:00Z", "2026-12-03T14:00:00Z"), practiced("set-02", "2026-11-21T02:00:00Z")];
    const view = shadowView(sets, all, LATE_NIGHT);

    expect(view.sets.every((set) => set.done)).toBe(true);
    expect(view.today?.id).toBe("set-01");
    expect(view.practicedToday).toBe(true);
  });
});
