// 字母課與發音規則課的形狀與規則 伺服器與畫面共用 內容在 content/lessons.json

/** 表格裡的一格 say 是按了要念的字 沒寫就念 text mute 的格子只顯示 */
export type SayCell = { text: string; say?: string; note?: string; mute?: boolean };
/** conj 是文法課的變化表 只顯示不念 highlight 是要標色的欄 */
export type LessonTable = { columns?: string[]; rows: { label?: string; cells: (SayCell | null)[] }[]; conj?: boolean; highlight?: number[] };

/** 例詞 念法照韓國語基礎辭典 src 是 krdict:<詞條編號> */
type LessonExample = { ko: string; pron: string; zh: string; src: string };

/** 規則的示意 寫法的字變成念法的字 */
type RuleDemo = { from: string[]; to: string[]; note: string };

/** 聽音選字 每題從一組裡念一個 選項就是那一組 */
export type ListenQuiz = { kind: "listen"; count: number; groups: string[][]; tip: string };

/** 這個詞怎麼念 answer 與 options 是念法 不含括號 */
export type PronItem = { ko: string; zh: string; answer: string; options: string[]; explain: string; src: string };
export type PronQuiz = { kind: "pron"; items: PronItem[] };

/** 文法課的例句 mark 是要標色的文法形式 src 是 tatoeba:<句子 id> 或 ai by 是 Tatoeba 的作者帳號 */
export type GrammarSentence = { ko: string; zh: string; mark: string[]; src: string; by?: string };

/** 例句旁 i 圓圈寫的來源 文法課的例句與跟讀共用 作者照授權要求寫完整 中文是本站翻的寫在 LICENSE.md */
export const sourceNote = (sentence: { src: string; by?: string }) => (sentence.src === "ai" ? "例句由 AI 撰寫" : `Tatoeba #${sentence.src.slice("tatoeba:".length)} ${sentence.by} CC BY 2.0 FR`);

/** 填空的空格 */
export const BLANK = "___";

/** 選擇題看中文選韓文 填空從選項選一個放進空格 排序把詞塊排成句子 accept 是也算對的其他順序 */
type ChoiceItem = { type: "choice"; prompt: string; answer: string; options: string[]; explain: string };
type FillItem = { type: "fill"; ko: string; zh: string; hint?: string; answer: string; options: string[]; explain: string };
type OrderItem = { type: "order"; zh: string; answer: string; chunks: string[]; accept?: string[]; explain: string };
export type GrammarItem = ChoiceItem | FillItem | OrderItem;
export type GrammarQuiz = { kind: "grammar"; items: GrammarItem[] };

/** 另一個 AI 盲審的紀錄 一輪一筆 不刪 scope 是看了哪些題目 issues 是提出幾個問題 */
export type LessonReview = { round: number; date: string; reviewer: string; scope: string; issues: number; resolution: string };

/** 1 字母 2 收音與發音規則 3 4 文法 1 級的基本句型 時間與否定 5 6 文法 2 級的連接與經驗 能力義務與請求 7 8 文法 3 級 9 10 文法 4 級 11 文法 5 級 12 文法 6 級 */
export type LessonStage = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type Lesson = {
  id: string;
  stage: LessonStage;
  title: string;
  /** 發音規則的韓文名稱或文法形式 例如 연음 -아요/어요 */
  ko?: string;
  heading: string;
  body: string[];
  table?: LessonTable;
  demo?: RuleDemo;
  examples?: LessonExample[];
  /** 文法課的例句與這一課的文法形式 每句的 mark 要含其中一個 */
  sentences?: GrammarSentence[];
  forms?: string[];
  quiz: ListenQuiz | PronQuiz | GrammarQuiz;
  review?: LessonReview[];
};

/** 課的 id 發出去就不改 拿掉的放 retired 進度留著 */
export type LessonContent = { lessons: Lesson[]; retired: string[] };

/** 進度表的 item id */
export const lessonItemId = (id: string) => `lesson:${id}`;
export const LESSON_ID_PATTERN = /^(?:letters|rule|grammar)-[a-z-]{1,30}$/;

/** 第一次就答對的比例 80 分以上算完成 */
const PASS_SCORE = 80;

export const isPassed = (score: number) => score >= PASS_SCORE;

/** 畫面上的一題 say 是答完可以念的句子 排序的 options 是打亂的詞塊 */
export type QuizKind = "listen" | "pron" | "choice" | "fill" | "order";
export type QuizQuestion = { key: string; kind: QuizKind; say: string; ko?: string; zh?: string; prompt?: string; hint?: string; answer: string; accept?: string[]; options: string[]; explain: string };

/** 答案或也算對的其他順序 */
export const isCorrect = (question: Pick<QuizQuestion, "answer" | "accept">, chosen: string) => chosen === question.answer || (question.accept ?? []).includes(chosen);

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
export function buildQuestions(quiz: ListenQuiz | PronQuiz | GrammarQuiz, random: () => number = Math.random): QuizQuestion[] {
  if (quiz.kind === "grammar") return quiz.items.map((item, i) => grammarQuestion(item, `g${i}`, random));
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

function grammarQuestion(item: GrammarItem, key: string, random: () => number): QuizQuestion {
  if (item.type === "choice") return { key, kind: "choice", say: item.answer, prompt: item.prompt, answer: item.answer, options: shuffled(item.options, random), explain: item.explain };
  if (item.type === "fill") return { key, kind: "fill", say: item.ko.replace(BLANK, item.answer), ko: item.ko, zh: item.zh, hint: item.hint, answer: item.answer, options: shuffled(item.options, random), explain: item.explain };
  return { key, kind: "order", say: item.answer, zh: item.zh, answer: item.answer, accept: item.accept, options: wrongOrder(item, random), explain: item.explain };
}

// 打亂後剛好是對的順序就再打亂 幾次都對時換兩塊的位置 只靠亂數偶爾會一開始就排好
function wrongOrder(item: OrderItem, random: () => number): string[] {
  let chunks = shuffled(item.chunks, random);
  for (let tries = 0; tries < 5 && isCorrect(item, chunks.join(" ")); tries++) chunks = shuffled(item.chunks, random);
  if (!isCorrect(item, chunks.join(" "))) return chunks;
  for (let i = 0; i < chunks.length; i++) {
    for (let j = i + 1; j < chunks.length; j++) {
      const swapped = [...chunks];
      [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
      if (!isCorrect(item, swapped.join(" "))) return swapped;
    }
  }
  return chunks;
}
