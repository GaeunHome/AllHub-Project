import { addDaysToKey, taipeiDateKey, weekdayOfKey } from "@/core/time";
import { lessonItemId, type Lesson } from "../lib/lesson-rules";
import { EXTRA_NEW, estimateMinutes, liveStreak, type DailyNew } from "../lib/rules";
import type { ProgressRow, StudySummary } from "../service/study";

// 今天由這裡用目前的台北日期挑 快取裡沒有現在的時間 過了午夜不會多算一天

export type WeekDay = { key: string; label: string; done: boolean; today: boolean };

export type TodayView = {
  today: string;
  due: number;
  fresh: number;
  minutes: number;
  streak: number;
  best: number;
  week: WeekDay[];
  /** 今天要做的都做完了 */
  finished: boolean;
  tomorrowDue: number;
  learned: number;
  total: number;
  dailyNew: DailyNew;
  extraNew: number;
};

const WEEK_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

/** 這週一到週日 有複習或完成課的日子打勾 */
export function weekOf(summary: Pick<StudySummary, "days">, today: string): WeekDay[] {
  const monday = addDaysToKey(today, -((weekdayOfKey(today) + 6) % 7));
  const active = new Set(summary.days.filter((day) => day.reviews > 0 || day.lessons > 0).map((day) => day.day));
  return WEEK_LABELS.map((label, i) => {
    const key = addDaysToKey(monday, i);
    return { key, label, done: active.has(key), today: key === today };
  });
}

const dueThrough = (dueByDay: Record<string, number>, day: string) => Object.entries(dueByDay).reduce((sum, [key, count]) => (key <= day ? sum + count : sum), 0);

/** total 是詞庫裡還沒拿掉的詞 learned 超過時新單字是 0 */
export function todayView(summary: StudySummary, total: number, now: Date): TodayView {
  const today = taipeiDateKey(now);
  const newToday = summary.days.find((day) => day.day === today)?.newCards ?? 0;
  const remaining = Math.max(0, total - summary.learned);
  const fresh = Math.min(remaining, Math.max(0, summary.dailyNew - newToday));
  const due = dueThrough(summary.dueByDay, today);
  return {
    today,
    due,
    fresh,
    minutes: estimateMinutes(due, fresh),
    streak: liveStreak(summary.streak, today),
    best: summary.streak.best,
    week: weekOf(summary, today),
    finished: due === 0 && fresh === 0,
    tomorrowDue: dueThrough(summary.dueByDay, addDaysToKey(today, 1)),
    learned: Math.min(summary.learned, total),
    total,
    dailyNew: summary.dailyNew,
    extraNew: Math.min(EXTRA_NEW, remaining),
  };
}

/** 課程地圖的一課 next 是建議的下一課 name 給報讀器 文法課的膠囊只寫形式 */
export type CourseLesson = { id: string; label: string; name: string; done: boolean; next: boolean };
export type CourseStageView = { no: number; title: string; sub: string; lessons: CourseLesson[]; done: number; total: number; current: boolean };

type StageInput = { no: number; title: string; sub: string; lessons: readonly (Pick<Lesson, "id" | "title" | "ko"> & { stage?: number })[] };

const fullName = (lesson: Pick<Lesson, "title" | "ko">) => (lesson.ko ? `${lesson.ko} ${lesson.title}` : lesson.title);

/** 課不鎖順序 照課程地圖的順序 第一個還沒及格的是建議的下一課 都完成了就沒有 */
export function courseView(stages: readonly StageInput[], progress: readonly ProgressRow[]): { stages: CourseStageView[]; next: string | null } {
  const completed = new Set(progress.filter((row) => row.completedAt !== null).map((row) => row.item));
  const next = stages.flatMap((stage) => stage.lessons).find((lesson) => !completed.has(lessonItemId(lesson.id)))?.id ?? null;
  return {
    next,
    stages: stages.map((stage) => {
      const lessons = stage.lessons.map((lesson) => ({ id: lesson.id, label: (lesson.stage ?? 0) >= 3 && lesson.ko ? lesson.ko : fullName(lesson), name: fullName(lesson), done: completed.has(lessonItemId(lesson.id)), next: lesson.id === next }));
      return { no: stage.no, title: stage.title, sub: stage.sub, lessons, done: lessons.filter((lesson) => lesson.done).length, total: lessons.length, current: lessons.some((lesson) => lesson.next) };
    }),
  };
}
