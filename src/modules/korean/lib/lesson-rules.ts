// 字母課與發音規則課的形狀與規則 伺服器與畫面共用 內容在 content/lessons.json

/** 表格裡的一格 say 是按了要念的字 沒寫就念 text mute 的格子只顯示 */
export type SayCell = { text: string; say?: string; note?: string; mute?: boolean };
export type LessonTable = { columns?: string[]; rows: { label?: string; cells: (SayCell | null)[] }[] };

/** 例詞 念法照韓國語基礎辭典 src 是 krdict:<詞條編號> */
export type LessonExample = { ko: string; pron: string; zh: string; src: string };

/** 規則的示意 寫法的字變成念法的字 */
export type RuleDemo = { from: string[]; to: string[]; note: string };

/** 聽音選字 每題從一組裡念一個 選項就是那一組 */
export type ListenQuiz = { kind: "listen"; count: number; groups: string[][]; tip: string };

/** 這個詞怎麼念 answer 與 options 是念法 不含括號 */
export type PronItem = { ko: string; zh: string; answer: string; options: string[]; explain: string; src: string };
export type PronQuiz = { kind: "pron"; items: PronItem[] };

/** 另一個 AI 盲審的紀錄 一輪一筆 不刪 scope 是看了哪些題目 issues 是提出幾個問題 */
export type LessonReview = { round: number; date: string; reviewer: string; scope: string; issues: number; resolution: string };

export type LessonStage = 1 | 2;

export type Lesson = {
  id: string;
  stage: LessonStage;
  title: string;
  /** 發音規則的韓文名稱 例如 연음 */
  ko?: string;
  heading: string;
  body: string[];
  table?: LessonTable;
  demo?: RuleDemo;
  examples?: LessonExample[];
  quiz: ListenQuiz | PronQuiz;
  review?: LessonReview[];
};

/** 課的 id 發出去就不改 拿掉的放 retired 進度留著 */
export type LessonContent = { lessons: Lesson[]; retired: string[] };

/** 進度表的 item id */
export const lessonItemId = (id: string) => `lesson:${id}`;
export const LESSON_ID_PATTERN = /^(?:letters|rule)-[a-z-]{2,30}$/;

/** 第一次就答對的比例 80 分以上算完成 */
export const PASS_SCORE = 80;

export const isPassed = (score: number) => score >= PASS_SCORE;

/** 畫面上的一題 聽音選字念 say 怎麼念的題目顯示 ko */
export type QuizQuestion = { key: string; kind: "listen" | "pron"; say: string; ko?: string; zh?: string; answer: string; options: string[]; explain: string };

const shuffled = <T>(items: readonly T[], random: () => number): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/**
 * 每一輪的題目 random 由呼叫的人給 伺服器產生好再交給畫面 hydration 才對得上
 * 聽音選字照組輪流出 同一組裡念的字盡量不重複
 */
export function buildQuestions(quiz: ListenQuiz | PronQuiz, random: () => number = Math.random): QuizQuestion[] {
  if (quiz.kind === "pron") {
    return quiz.items.map((item, i) => ({ key: `p${i}`, kind: "pron", say: item.ko, ko: item.ko, zh: item.zh, answer: item.answer, options: shuffled(item.options, random), explain: item.explain }));
  }
  const groups = shuffled(quiz.groups, random);
  const left = groups.map((group) => shuffled(group, random));
  return Array.from({ length: quiz.count }, (_, i) => {
    const g = i % groups.length;
    if (left[g].length === 0) left[g] = shuffled(groups[g], random);
    const answer = left[g].pop()!;
    return { key: `l${i}`, kind: "listen" as const, say: answer, answer, options: shuffled(groups[g], random), explain: quiz.tip };
  });
}

/**
 * 練習的進度 queue 是還要出的題目編號 第一次答錯的排到最後再出一次
 * firstTry 是每題第一次有沒有答對 還沒答是 null
 */
export type Practice = { queue: number[]; firstTry: (boolean | null)[] };

export const startPractice = (count: number): Practice => ({ queue: Array.from({ length: count }, (_, i) => i), firstTry: Array(count).fill(null) });

export function answerPractice(practice: Practice, correct: boolean): Practice {
  const [current, ...rest] = practice.queue;
  if (current === undefined) return practice;
  if (practice.firstTry[current] !== null) return { ...practice, queue: rest };
  const firstTry = practice.firstTry.map((value, i) => (i === current ? correct : value));
  return { queue: correct ? rest : [...rest, current], firstTry };
}

/** 正在出的這題是不是第二次 */
export const isRetry = (practice: Practice) => practice.queue.length > 0 && practice.firstTry[practice.queue[0]] !== null;

/** 第一次就答對的比例 四捨五入成整數 */
export function practiceScore(practice: Practice): number {
  const total = practice.firstTry.length;
  return total === 0 ? 0 : Math.round((practice.firstTry.filter((value) => value === true).length * 100) / total);
}
