import grammar from "./content/grammar.json";
import content from "./content/lessons.json";
import { LESSON_ID_PATTERN, lessonItemId, type Lesson, type LessonContent, type LessonStage } from "./lesson-rules";

// 課的內容只在伺服器讀 頁面把要用的那一課交給畫面 client 元件不能 import 這個檔
// 字母與發音規則用了辭典的念法 是 CC BY-SA 文法課是自己寫的與 Tatoeba 的句子 分開放

const CONTENT = [content, grammar] as LessonContent[];

/** 照課程地圖的順序 */
const LESSONS: readonly Lesson[] = CONTENT.flatMap((file) => file.lessons);

const BY_ID = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));
const ITEMS = new Set(LESSONS.map((lesson) => lessonItemId(lesson.id)));

export const findLesson = (id: string): Lesson | undefined => (LESSON_ID_PATTERN.test(id) ? BY_ID.get(id) : undefined);

/** 文法課是第三段以後 及格後排進間隔複習 */
export const findGrammarLesson = (id: string): Lesson | undefined => {
  const lesson = findLesson(id);
  return lesson && lesson.stage >= 3 ? lesson : undefined;
};

/** 課程地圖的一段 */
type CourseStage = { no: number; title: string; sub: string; lessons: readonly Lesson[] };

const STAGE_TITLES: Record<LessonStage, { title: string; sub: string }> = {
  1: { title: "韓文字母", sub: "母音、子音、組字" },
  2: { title: "收音與發音規則", sub: "連音、硬音化、鼻音化" },
  3: { title: "文法 1 級：基本句型", sub: "-입니다、은/는、해요體" },
  4: { title: "文法 1 級：時間與否定", sub: "過去、否定、-고 싶다" },
  5: { title: "文法 2 級：連接與經驗", sub: "-아서/어서、-(으)면、-고 있다" },
  6: { title: "文法 2 級：能力、義務與請求", sub: "-(으)ㄹ 수 있다、-아/어 주세요" },
  7: { title: "文法 3 級：推測、原因與時間", sub: "-(으)ㄹ 것 같다、-기 때문에、-(으)ㄹ 때" },
  8: { title: "文法 3 級：變化、目的與轉述", sub: "-게 되다、-기로 하다、-다고 하다" },
  9: { title: "文法 4 級：原因、讓步與對比", sub: "-(느)ㄴ다、-느라고、-더라도" },
  10: { title: "文法 4 級：被動、使動與書面表達", sub: "-이/히/리/기-、-는지、-(으)ㄹ 수밖에 없다" },
  11: { title: "文法 5 級：判斷與條件", sub: "-(으)므로、-는 한、-(으)ㄹ 리가 없다" },
  12: { title: "文法 6 級：正式與書面語", sub: "-고자、-는 바、에 불과하다" },
};

export const COURSE_STAGES: readonly CourseStage[] = ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const).map((stage) => ({ no: stage, ...STAGE_TITLES[stage], lessons: LESSONS.filter((lesson) => lesson.stage === stage) }));

/** 進度只收現在有的課 拿掉的課不再收 */
export const isKnownProgressItem = (item: string): boolean => ITEMS.has(item);
