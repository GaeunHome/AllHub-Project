import content from "./content/lessons.json";
import { LESSON_ID_PATTERN, lessonItemId, type Lesson, type LessonContent, type LessonStage } from "./lesson-rules";

// 課的內容只在伺服器讀 頁面把要用的那一課交給畫面 client 元件不能 import 這個檔

const CONTENT = content as LessonContent;

/** 照課程地圖的順序 */
export const LESSONS: readonly Lesson[] = CONTENT.lessons;

const BY_ID = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));
const ITEMS = new Set(LESSONS.map((lesson) => lessonItemId(lesson.id)));

export const findLesson = (id: string): Lesson | undefined => (LESSON_ID_PATTERN.test(id) ? BY_ID.get(id) : undefined);

/** 課程地圖的一段 文法兩段之後開放 */
export type CourseStage = { no: number; title: string; sub: string; lessons: readonly Lesson[] };

const STAGE_TITLES: Record<LessonStage, { title: string; sub: string }> = {
  1: { title: "韓文字母", sub: "母音、子音、組字" },
  2: { title: "收音與發音規則", sub: "連音、硬音化、鼻音化" },
};

export const COURSE_STAGES: readonly CourseStage[] = ([1, 2] as const).map((stage) => ({ no: stage, ...STAGE_TITLES[stage], lessons: LESSONS.filter((lesson) => lesson.stage === stage) }));

/** 還沒開放的段 只寫名稱 */
export const LOCKED_STAGES = [
  { no: 3, title: "文法 1 級", sub: "基本句型、時間與否定" },
  { no: 4, title: "文法 2 級", sub: "連接與理由" },
] as const;

/** 進度只收現在有的課 拿掉的課不再收 */
export const isKnownProgressItem = (item: string): boolean => ITEMS.has(item);
