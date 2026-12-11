// TOPIK II 寫作的題目檢查與盲審輸出 題目與範文由 AI 在開發時寫進 writing.json 不經 build
// 用純 node 執行 相對路徑寫 .ts 型別一律 import type 用法見 docs/development.md

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LessonReview } from "../modules/korean/lib/lesson-rules.ts";
import { WRITING_PROMPT_ID, countCells, findWritingType, typeOfPrompt, type BlankMark, type ChartPrompt, type EssayPrompt, type FillPrompt, type WritingContent, type WritingPrompt } from "../modules/korean/lib/writing-rules.ts";
import { SIMPLIFIED_CHARS } from "./korean-simplified.ts";

const WRITING_FILE = fileURLToPath(new URL("../modules/korean/lib/content/writing.json", import.meta.url));
const WRITING_LOCK_FILE = fileURLToPath(new URL("../modules/korean/lib/content/writing.lock", import.meta.url));

/** 韓文欄 韓文 數字與常用的符號 不能有漢字 中文與中間點 */
const KO_TEXT = /^[가-힣ㄱ-ㆎ0-9A-Za-z .,!?~:;()'"%/~→\n㉠㉡-]+$/u;
const MARKS: readonly BlankMark[] = ["㉠", "㉡"];
const NOTE_MAX_LENGTH = 40;
/** 53 54 的範文用 -다 的文章體 不能有 -습니다 與 -아요/어요 */
const SPOKEN_ENDING = /(습니다|ㅂ니다|요)[.?!]/u;
const FORMS = { 51: ["email", "notice", "message"], 52: ["text"] } as const;

export function readWriting(): WritingContent {
  return existsSync(WRITING_FILE) ? (JSON.parse(readFileSync(WRITING_FILE, "utf8")) as WritingContent) : { prompts: [], retired: [] };
}

export function readWritingLock(): string[] {
  if (!existsSync(WRITING_LOCK_FILE)) return [];
  return readFileSync(WRITING_LOCK_FILE, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

const simplifiedIn = (text: string) => [...new Set([...text].filter((ch) => SIMPLIFIED_CHARS.has(ch)))];

function zhProblems(text: string | undefined, where: string): string[] {
  if (!text) return [`${where}是空的`];
  const simplified = simplifiedIn(text);
  return [...(simplified.length > 0 ? [`${where}有簡體字 ${simplified.join("")}（${text.slice(0, 20)}）`] : []), ...(text.includes("·") ? [`${where}有「·」`] : [])];
}

const koProblems = (text: string | undefined, where: string): string[] => (!text ? [`${where}是空的`] : KO_TEXT.test(text) ? [] : [`${where}有韓文以外的字（${text.slice(0, 20)}）`]);

function reviewProblems(review: LessonReview[] | undefined, at: string): string[] {
  return (review ?? []).flatMap((round, i) => [
    ...(round.round !== i + 1 ? [`${at}：盲審紀錄要照第 1 輪起依序排`] : []),
    ...(!/^\d{4}-\d{2}-\d{2}$/.test(round.date) || !round.reviewer || !round.scope || !round.resolution ? [`${at}：第 ${round.round} 輪的盲審紀錄缺日期、模型、範圍或處理`] : []),
    ...(!Number.isInteger(round.issues) || round.issues < 0 ? [`${at}：第 ${round.round} 輪的問題數不是整數`] : []),
    ...zhProblems(round.scope, `${at}：盲審的範圍`),
    ...zhProblems(round.resolution, `${at}：盲審的處理`),
  ]);
}

const pairsProblems = (pairs: { ko: string; zh: string }[], at: string, what: string, min: number, max: number): string[] => [
  ...(pairs.length < min || pairs.length > max ? [`${at}：${what}要 ${min}–${max} 個`] : []),
  ...pairs.flatMap((pair, i) => [...(pair.ko ? [] : [`${at}：第 ${i + 1} 個${what}的韓文是空的`]), ...zhProblems(pair.zh, `${at}：第 ${i + 1} 個${what}的中文`)]),
];

function fillProblems(prompt: FillPrompt, at: string): string[] {
  const problems: string[] = [];
  if (!(FORMS[prompt.type] as readonly string[]).includes(prompt.form)) problems.push(`${at}：${prompt.type} 題的 form 不能是 ${prompt.form}`);
  if (prompt.form === "email" || prompt.form === "notice") {
    problems.push(...koProblems(prompt.title, `${at}：標題`), ...zhProblems(prompt.titleZh, `${at}：標題的中文`));
  } else if (prompt.title !== undefined || prompt.titleZh !== undefined) problems.push(`${at}：只有電子郵件與公告有標題`);
  if (prompt.passage.length === 0 || prompt.passage.length !== prompt.zh.length) problems.push(`${at}：passage 與 zh 要一行對一行`);
  prompt.passage.forEach((line, i) => problems.push(...koProblems(line, `${at}：第 ${i + 1} 行`)));
  prompt.zh.forEach((line, i) => problems.push(...zhProblems(line, `${at}：第 ${i + 1} 行的中文`)));
  const ko = prompt.passage.join("\n");
  const zh = prompt.zh.join("\n");
  for (const mark of MARKS) {
    if (ko.split(`(${mark})`).length !== 2) problems.push(`${at}：短文的 (${mark}) 要剛好一個`);
    if (zh.split(`（${mark}）`).length !== 2) problems.push(`${at}：中文的（${mark}）要剛好一個`);
    const blank = prompt.blanks[mark];
    if (!blank) {
      problems.push(`${at}：沒有 ${mark} 的答案`);
      continue;
    }
    problems.push(...koProblems(blank.answer, `${at}：${mark} 的答案`));
    if (blank.also.length < 1 || blank.also.length > 4) problems.push(`${at}：${mark} 也可以的寫法要 1–4 個`);
    blank.also.forEach((also, i) => problems.push(...koProblems(also, `${at}：${mark} 第 ${i + 1} 個也可以的寫法`)));
    if (new Set([blank.answer, ...blank.also]).size !== blank.also.length + 1) problems.push(`${at}：${mark} 的寫法有重複`);
    if ([blank.answer, ...blank.also].some((text) => /[.?!]$/.test(text))) problems.push(`${at}：${mark} 的寫法不放句尾的標點 短文裡空格後面已經有了`);
  }
  if (Object.keys(prompt.blanks).length !== MARKS.length) problems.push(`${at}：空格只有 ㉠ ㉡`);
  problems.push(...zhProblems(prompt.note, `${at}：要注意`));
  if ([...prompt.note].length > NOTE_MAX_LENGTH) problems.push(`${at}：要注意超過 ${NOTE_MAX_LENGTH} 字`);
  problems.push(...pairsProblems(prompt.words, at, "生詞", 3, 6));
  return problems;
}

function modelProblems(prompt: ChartPrompt | EssayPrompt, at: string): string[] {
  const problems: string[] = [];
  const range = findWritingType(prompt.type)!.range!;
  const cells = countCells(prompt.model);
  if (cells < range[0] || cells > range[1]) problems.push(`${at}：範文 ${cells} 字 不在 ${range[0]}–${range[1]} 字`);
  problems.push(...koProblems(prompt.model, `${at}：範文`), ...zhProblems(prompt.modelZh, `${at}：範文的中文`), ...zhProblems(prompt.zh, `${at}：題目的中文`));
  if (SPOKEN_ENDING.test(prompt.model)) problems.push(`${at}：範文要用 -다 的文章體`);
  if (prompt.model.split("\n").length !== prompt.modelZh.split("\n").length) problems.push(`${at}：範文與中文的段落數不一樣`);
  if (prompt.points.length < 3 || prompt.points.length > 5) problems.push(`${at}：重點要 3–5 個`);
  prompt.points.forEach((point, i) => problems.push(...zhProblems(point, `${at}：第 ${i + 1} 個重點`)));
  problems.push(...pairsProblems(prompt.expressions, at, "說法", 4, 6));
  return problems;
}

function chartProblems(prompt: ChartPrompt, at: string): string[] {
  const problems = [...koProblems(prompt.topic, `${at}：主題`), ...zhProblems(prompt.topicZh, `${at}：主題的中文`)];
  if (prompt.charts.length < 1 || prompt.charts.length > 2) problems.push(`${at}：圖表要一到兩張`);
  prompt.charts.forEach((chart, i) => {
    const where = `${at}：第 ${i + 1} 張圖表`;
    if (chart.kind !== "bar" && chart.kind !== "line") problems.push(`${where}的 kind 只能是 bar 或 line`);
    problems.push(...koProblems(chart.title, `${where}的標題`), ...koProblems(chart.unit, `${where}的單位`));
    if (chart.labels.length < 2) problems.push(`${where}至少兩個標籤`);
    chart.labels.forEach((label) => problems.push(...koProblems(label, `${where}的標籤`)));
    if (chart.series.length < 1) problems.push(`${where}沒有資料`);
    for (const series of chart.series) {
      problems.push(...koProblems(series.name, `${where}的資料名稱`));
      if (series.values.length !== chart.labels.length || !series.values.every((value) => Number.isFinite(value) && value >= 0)) problems.push(`${where}的 ${series.name} 要每個標籤一個不是負數的值`);
    }
  });
  for (const box of prompt.boxes ?? []) {
    problems.push(...koProblems(box.title, `${at}：方框的標題`));
    if (box.lines.length === 0) problems.push(`${at}：方框 ${box.title} 是空的`);
    box.lines.forEach((line) => problems.push(...koProblems(line, `${at}：方框 ${box.title}`)));
  }
  return [...problems, ...modelProblems(prompt, at)];
}

function essayProblems(prompt: EssayPrompt, at: string): string[] {
  const problems = [...koProblems(prompt.intro, `${at}：說明`)];
  if (prompt.questions.length < 2 || prompt.questions.length > 3) problems.push(`${at}：問題要 2–3 個`);
  prompt.questions.forEach((question, i) => problems.push(...koProblems(question, `${at}：第 ${i + 1} 個問題`)));
  const paragraphs = prompt.model.split("\n").length;
  if (paragraphs < 3 || paragraphs > 5) problems.push(`${at}：範文要 3–5 段`);
  return [...problems, ...modelProblems(prompt, at)];
}

function promptProblems(prompt: WritingPrompt): string[] {
  const at = prompt.id;
  if (!WRITING_PROMPT_ID.test(prompt.id)) return [`${at}：id 要是 w51-001 這種格式`];
  if (typeOfPrompt(prompt.id) !== prompt.type) return [`${at}：id 的題號跟 type 不一樣`];
  const body = prompt.type === 53 ? chartProblems(prompt, at) : prompt.type === 54 ? essayProblems(prompt, at) : fillProblems(prompt, at);
  return [...body, ...reviewProblems(prompt.review, at)];
}

export function checkWriting(content: WritingContent, lock: string[]): string[] {
  const problems: string[] = [];
  const lockSet = new Set(lock);
  if (lockSet.size !== lock.length) problems.push("writing.lock 有重複的 id");
  const ids = new Set<string>();
  content.prompts.forEach((prompt, i) => {
    if (ids.has(prompt.id)) problems.push(`${prompt.id}：id 重複`);
    ids.add(prompt.id);
    if (!lockSet.has(prompt.id)) problems.push(`${prompt.id}：沒有寫進 writing.lock`);
    const prev = content.prompts[i - 1];
    if (prev && prev.id.localeCompare(prompt.id) >= 0) problems.push(`${prompt.id}：要照 id 排`);
    problems.push(...promptProblems(prompt));
  });
  const retired = new Set(content.retired);
  for (const id of retired) {
    if (ids.has(id)) problems.push(`${id}：retired 了還在題庫裡`);
    if (!lockSet.has(id)) problems.push(`${id}：retired 的 id 不在 writing.lock`);
  }
  for (const id of lock) {
    if (!WRITING_PROMPT_ID.test(id)) problems.push(`${id}：writing.lock 只放題目的 id`);
    else if (!ids.has(id) && !retired.has(id)) problems.push(`${id}：在 writing.lock 裡卻不見了 拿掉的題目要標 retired`);
  }
  return problems;
}

/**
 * 給另一個 AI 盲審 quiz 只有考生作答前看得到的 51 52 的短文 53 的圖表與方框 54 的說明與問題
 * content 另外有答案 範文 中文翻譯 重點 說法與生詞
 */
export function writingForReview(content: WritingContent, kind: "quiz" | "content"): Record<string, unknown>[] {
  if (kind === "content")
    return content.prompts.map((prompt) => {
      const copy: Record<string, unknown> = { ...prompt };
      delete copy.review;
      return copy;
    });
  return content.prompts.map((prompt) => {
    if (prompt.type === 53) return { id: prompt.id, type: prompt.type, topic: prompt.topic, charts: prompt.charts, ...(prompt.boxes ? { boxes: prompt.boxes } : {}) };
    if (prompt.type === 54) return { id: prompt.id, type: prompt.type, intro: prompt.intro, questions: prompt.questions };
    return { id: prompt.id, type: prompt.type, form: prompt.form, ...(prompt.title ? { title: prompt.title } : {}), passage: prompt.passage };
  });
}
