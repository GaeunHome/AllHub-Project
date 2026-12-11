import type { LessonReview } from "./lesson-rules";

// TOPIK II 寫作 51 到 54 題的形狀與規則 伺服器 畫面與檢查工具共用 內容在 content/writing.json
// 除了型別不 import 別的檔 src/dev/korean-content.ts 用純 node 載入

export type WritingTypeId = 51 | 52 | 53 | 54;

export type BlankMark = "㉠" | "㉡";

/** answer 是最好的寫法 also 是也算對的寫法 */
export type WritingBlank = { answer: string; also: string[] };

type WritingWord = { ko: string; zh: string };

/** 範文用到 值得學的說法 */
type WritingExpression = { ko: string; zh: string };

/** 51 是電子郵件 公告 訊息 52 是說明文 passage 一行一段 空格寫 (㉠) (㉡) */
export type FillPrompt = {
  id: string;
  type: 51 | 52;
  form: "email" | "notice" | "message" | "text";
  title?: string;
  titleZh?: string;
  passage: string[];
  zh: string[];
  blanks: Record<BlankMark, WritingBlank>;
  note: string;
  words: WritingWord[];
  review?: LessonReview[];
};

export type WritingChart = { kind: "bar" | "line"; title: string; unit: string; labels: string[]; series: { name: string; values: number[] }[] };

/** 53 題 看圖表寫說明文 boxes 是圖表旁邊的方框 例如原因與展望 */
export type ChartPrompt = {
  id: string;
  type: 53;
  topic: string;
  topicZh: string;
  charts: WritingChart[];
  boxes?: { title: string; lines: string[] }[];
  zh: string;
  model: string;
  modelZh: string;
  points: string[];
  expressions: WritingExpression[];
  review?: LessonReview[];
};

/** 54 題 論述文 intro 是方框裡的說明 questions 是要回答的問題 */
export type EssayPrompt = {
  id: string;
  type: 54;
  intro: string;
  questions: string[];
  zh: string;
  model: string;
  modelZh: string;
  points: string[];
  expressions: WritingExpression[];
  review?: LessonReview[];
};

export type WritingPrompt = FillPrompt | ChartPrompt | EssayPrompt;

/** 題目的 id 發出去就不改 拿掉的放 retired 進度留著 */
export type WritingContent = { prompts: WritingPrompt[]; retired: string[] };

export const WRITING_PROMPT_ID = /^w5[1-4]-\d{3}$/;

/** range 是要寫的字數 填空題沒有 ask 是考卷上的說明 minutes 是練習時建議的時間 四題加起來是正式考試的 50 分鐘 */
export type WritingType = { type: WritingTypeId; name: string; desc: string; need: string; points: number; minutes: number; range?: readonly [number, number]; ask: string };

export const WRITING_TYPES: readonly WritingType[] = [
  { type: 51, name: "實用文填空", desc: "公告、電子郵件這類短文，㉠ ㉡ 各寫一句", need: "兩句", points: 10, minutes: 5, ask: "다음 글의 ㉠과 ㉡에 알맞은 말을 각각 쓰시오. (10점)" },
  { type: 52, name: "說明文填空", desc: "說明文的兩個空格，照前後的邏輯各寫一句", need: "兩句", points: 10, minutes: 5, ask: "다음 글의 ㉠과 ㉡에 알맞은 말을 각각 한 문장으로 쓰시오. (10점)" },
  { type: 53, name: "圖表說明", desc: "看圖表寫一段說明文，不寫自己的意見", need: "200–300 字", points: 30, minutes: 15, range: [200, 300], ask: "다음을 참고하여 200~300자로 글을 쓰시오. 단, 글의 제목은 쓰지 마시오. (30점)" },
  { type: 54, name: "論述文", desc: "照題目的問題寫一篇有開頭、論點與結論的文章", need: "600–700 字", points: 50, minutes: 25, range: [600, 700], ask: "다음을 참고하여 600~700자로 글을 쓰시오. 단, 문제를 그대로 옮겨 쓰지 마시오. (50점)" },
];

/** 作答時旁邊的寫法提示 每一型都一樣 不提示這一題的答案 */
export const WRITING_TIPS: Record<WritingTypeId, { steps: readonly (readonly [string, string])[]; expressions: readonly string[] }> = {
  51: {
    steps: [
      ["看前後", "空格後面接什麼標點與語尾，答案就寫到那裡"],
      ["看對象", "信與公告用 -습니다，訊息照對象用 -아요/어요"],
      ["一句寫完", "每個空格寫一句，意思要接得上前後文"],
    ],
    expressions: ["-(으)ㄹ 수 있을까요", "-아/어 주시면 감사하겠습니다", "-(으)려고 합니다", "-기 바랍니다"],
  },
  52: {
    steps: [
      ["找關係", "空格前後是原因、轉折、舉例還是結論"],
      ["用文章體", "整段是 -(ㄴ/는)다 的文章體，答案也一樣"],
      ["一句寫完", "每個空格寫一句，不重複前面已經寫過的話"],
    ],
    expressions: ["-기 때문이다", "-(으)ㄴ/는 것이 좋다", "-아/어야 한다", "-(으)ㄹ 수 있다"],
  },
  53: {
    steps: [
      ["開頭", "寫這是什麼調查或資料"],
      ["變化", "每條線或每組長條各寫從多少變成多少"],
      ["原因", "方框裡的原因接 -기 때문이다"],
      ["展望", "照資料寫，不加自己的意見"],
    ],
    expressions: ["-에서 -(으)로 늘다", "-(으)ㄴ 반면", "-(으)ㄴ 것으로 나타나다", "-기 때문이다", "-(으)ㄹ 것으로 예상되다"],
  },
  54: {
    steps: [
      ["開頭", "用題目的背景帶出主題，不照抄題目"],
      ["本文", "每個問題寫一段，先寫結論再寫理由"],
      ["結論", "最後一段總結自己的看法"],
      ["文體", "整篇用 -(ㄴ/는)다，不用 -아요/어요 與 -습니다"],
    ],
    expressions: ["-는 이유는 -기 때문이다", "먼저 / 또한 / 더 나아가", "-아/어야 할 것이다", "이처럼", "따라서"],
  },
};

export const findWritingType = (type: number | string): WritingType | undefined => WRITING_TYPES.find((entry) => String(entry.type) === String(type));

/** 53 的題目照考卷寫 主題放在引號裡 */
export const chartAsk = (topic: string) => `다음은 '${topic}'에 대한 자료이다. 이 내용을 200~300자의 글로 쓰시오. 단, 글의 제목은 쓰지 마시오. (30점)`;

/** 模擬寫作 53 加 54 一起寫 跟正式考試一樣 50 分鐘 */
export const MOCK_WRITING_MINUTES = 50;

/** 寫完照跟讀的做法自評 */
export const WRITING_RATINGS = [
  { score: 0, label: "要再練" },
  { score: 50, label: "差不多" },
  { score: 100, label: "很好" },
] as const;

export type WritingScore = (typeof WRITING_RATINGS)[number]["score"];

export const isWritingScore = (score: number): score is WritingScore => WRITING_RATINGS.some((rating) => rating.score === score);

// ---------- 原稿紙 ----------

export const SHEET_COLS = 20;

/** indent 是段落開頭空的那一格 pad 是換段時上一段剩下的格子 tail 是擠在同一格的句號或逗號 */
export type SheetCell = { text: string; kind: "char" | "alnum" | "punct" | "space" | "indent" | "pad"; tail?: string };

const ALNUM = /[0-9A-Za-z]/;
const PUNCT = /[.,?!:;'"“”‘’()~…-]/;
/** 句號與逗號後面不再空一格 */
const NO_SPACE_AFTER = /^[.,]$/;
/** 落在一列的開頭時跟前一格擠在一起 */
const TAIL_PUNCT = /^[.,?!]$/;

/** 照 TOPIK 原稿紙的寫法排 一列 20 格 回傳每一格 用掉幾格就是字數 */
export function layoutSheet(text: string, cols = SHEET_COLS): SheetCell[] {
  const cells: SheetCell[] = [];
  const atRowStart = () => cells.length % cols === 0;
  const paragraphs = text
    .normalize("NFC")
    .split(/\r?\n|\r/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  for (const paragraph of paragraphs) {
    while (!atRowStart()) cells.push({ text: "", kind: "pad" });
    cells.push({ text: "", kind: "indent" });
    const chars = [...paragraph];
    for (let i = 0; i < chars.length; ) {
      const ch = chars[i];
      if (/\s/.test(ch)) {
        while (i < chars.length && /\s/.test(chars[i])) i++;
        const prev = cells[cells.length - 1];
        if (atRowStart() || (prev.kind === "punct" && NO_SPACE_AFTER.test(prev.text)) || (prev.tail !== undefined && NO_SPACE_AFTER.test(prev.tail))) continue;
        cells.push({ text: "", kind: "space" });
        continue;
      }
      if (ALNUM.test(ch)) {
        const pair = i + 1 < chars.length && ALNUM.test(chars[i + 1]);
        cells.push({ text: pair ? ch + chars[i + 1] : ch, kind: "alnum" });
        i += pair ? 2 : 1;
        continue;
      }
      const prev = cells[cells.length - 1];
      if (TAIL_PUNCT.test(ch) && atRowStart() && prev.kind !== "pad" && prev.tail === undefined) {
        prev.tail = ch;
        i++;
        continue;
      }
      cells.push({ text: ch, kind: PUNCT.test(ch) ? "punct" : "char" });
      i++;
    }
  }
  return cells;
}

export const countCells = (text: string): number => layoutSheet(text).length;

export type LengthState = "short" | "ok" | "over";

/** 53 與 54 題的字數在不在範圍內 填空題一律 ok */
export function lengthState(type: WritingTypeId, count: number): LengthState {
  const range = findWritingType(type)?.range;
  if (!range) return "ok";
  return count < range[0] ? "short" : count > range[1] ? "over" : "ok";
}

// ---------- 51 52 的答案 ----------

const tidyAnswer = (text: string) =>
  text
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.?!。]+$/, "")
    .trim();

/** 寫的跟參考答案或也可以的寫法一樣 多打的空格與句尾的標點不算 空格後面本來就有 其他要自己對照 */
export function blankMatch(text: string, blank: WritingBlank): "answer" | "also" | null {
  const mine = tidyAnswer(text);
  if (mine === "") return null;
  if (mine === tidyAnswer(blank.answer)) return "answer";
  return blank.also.some((also) => tidyAnswer(also) === mine) ? "also" : null;
}

// ---------- 進度表 ----------

/**
 * korean_progress 的 item id 自評 write:<題目> 存最近一次 字數 write:<題目>:len 存字數除以 10
 * 模擬寫作 write:mock:<題目> 也是字數除以 10 同一次交卷的時間一樣
 */
export const writingItemId = (prompt: string) => `write:${prompt}`;
export const writingLengthItemId = (prompt: string) => `write:${prompt}:len`;
export const mockItemId = (prompt: string) => `write:mock:${prompt}`;

export type WritingItemRef = { kind: "score" | "length" | "mock"; prompt: string };

export function parseWritingItem(item: string): WritingItemRef | null {
  const parts = item.split(":");
  if (parts[0] !== "write") return null;
  if (parts.length === 2 && WRITING_PROMPT_ID.test(parts[1])) return { kind: "score", prompt: parts[1] };
  if (parts.length === 3 && parts[2] === "len" && WRITING_PROMPT_ID.test(parts[1])) return { kind: "length", prompt: parts[1] };
  if (parts.length === 3 && parts[1] === "mock" && WRITING_PROMPT_ID.test(parts[2])) return { kind: "mock", prompt: parts[2] };
  return null;
}

/** best_score 最多 100 字數除以 10 存 畫面寫約幾字 */
export const lengthItemScore = (cells: number): number => Math.min(100, Math.round(cells / 10));

export const typeOfPrompt = (prompt: string): WritingTypeId => Number(prompt.slice(1, 3)) as WritingTypeId;
