// TOPIK I 練習的題目檢查與盲審輸出 題目由 AI 在開發時寫進 topik.json 不經 build
// 用純 node 執行 相對路徑寫 .ts 型別一律 import type 用法見 docs/development.md

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LessonReview } from "../modules/korean/lib/lesson-rules.ts";
import {
  PICTURE_PEOPLE,
  PICTURE_PROPS,
  PICTURE_SLOTS,
  PICTURE_THINGS,
  TOPIK_BLANK,
  TOPIK_PAPER_ID,
  TOPIK_POINTS,
  TOPIK_SET_ID,
  FULL_EXAM,
  findTopikType,
  questionIdsOf,
  typeOfNumber,
  typeOrder,
  type PictureItem,
  type PictureProp,
  type TopikContent,
  type TopikPaper,
  type TopikPassage,
  type TopikPicture,
  type TopikSet,
  type TopikTypeId,
} from "../modules/korean/lib/topik-rules.ts";
import { SIMPLIFIED_CHARS } from "./korean-simplified.ts";

const TOPIK_FILE = fileURLToPath(new URL("../modules/korean/lib/content/topik.json", import.meta.url));
const TOPIK_LOCK_FILE = fileURLToPath(new URL("../modules/korean/lib/content/topik.lock", import.meta.url));

/** 韓文欄 韓文 數字 時間與公告常用的符號 不能有漢字 中文與中間點 */
const KO_TEXT = /^[가-힣ㄱ-ㆎ0-9A-Za-z .,!?~:;()'"%/※㉠-㉣-]+$/u;
/** i 圓圈與插圖說明一樣 一則不超過 40 字 */
const ALT_MAX_LENGTH = 40;
const LISTEN_LINES = { min: 1, max: 8 };

export function readTopik(): TopikContent {
  return existsSync(TOPIK_FILE) ? (JSON.parse(readFileSync(TOPIK_FILE, "utf8")) as TopikContent) : { sets: [], papers: [], retired: { questions: [], papers: [] } };
}

export function readTopikLock(): string[] {
  if (!existsSync(TOPIK_LOCK_FILE)) return [];
  return readFileSync(TOPIK_LOCK_FILE, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

const simplifiedIn = (text: string) => [...new Set([...text].filter((ch) => SIMPLIFIED_CHARS.has(ch)))];

/** 中文欄 簡體字與中間點 */
function zhProblems(text: string | undefined, where: string): string[] {
  if (!text) return [`${where}是空的`];
  const simplified = simplifiedIn(text);
  return [...(simplified.length > 0 ? [`${where}有簡體字 ${simplified.join("")}（${text.slice(0, 20)}）`] : []), ...(text.includes("·") ? [`${where}有「·」`] : [])];
}

/** 韓文欄 只有韓文與符號 */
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

const isPerson = (item: PictureItem): item is Extract<PictureItem, { el: "man" | "woman" }> => (PICTURE_PEOPLE as readonly string[]).includes(item.el);
const isProp = (item: PictureItem): item is Extract<PictureItem, { el: PictureProp }> => (PICTURE_PROPS as readonly string[]).includes(item.el);

/** 一張插圖 元件 位置 姿勢與拿的東西都要是認得的 放在桌上的那一格要有桌子 */
function pictureProblems(picture: TopikPicture, where: string): string[] {
  const problems: string[] = [];
  if (picture.scene !== "indoor" && picture.scene !== "outdoor") problems.push(`${where}的場景要是 indoor 或 outdoor`);
  if (picture.rain && picture.scene !== "outdoor") problems.push(`${where}只有戶外才能下雨`);
  if (picture.items.length === 0) problems.push(`${where}沒有東西`);
  const known = [...PICTURE_PEOPLE, ...PICTURE_THINGS, ...PICTURE_PROPS] as string[];
  for (const item of picture.items) {
    const at = `${where}的 ${item.el}`;
    if (!known.includes(item.el)) problems.push(`${at}不是認得的元件`);
    if (!Number.isInteger(item.at) || item.at < 0 || item.at >= PICTURE_SLOTS) problems.push(`${at}的位置要是 0 到 ${PICTURE_SLOTS - 1}`);
    if (item.el === "bus" && item.at > PICTURE_SLOTS - 2) problems.push(`${at}公車佔兩格 最右只能放在 ${PICTURE_SLOTS - 2}`);
    if (isPerson(item)) {
      if (item.pose !== undefined && !["stand", "sit", "walk"].includes(item.pose)) problems.push(`${at}的姿勢要是 stand sit walk`);
      if (item.hold !== undefined && !(PICTURE_PROPS as readonly string[]).includes(item.hold)) problems.push(`${at}拿的東西不是認得的小物`);
      if (item.face !== undefined && item.face !== "left" && item.face !== "right") problems.push(`${at}的朝向要是 left 或 right`);
    }
    if (isProp(item) && item.on !== undefined) {
      if (item.on !== "table" && item.on !== "shelf") problems.push(`${at}只能放在 table 或 shelf 上`);
      else if (!picture.items.some((other) => other.el === item.on && other.at === item.at)) problems.push(`${at}放在 ${item.on} 上 但同一格沒有 ${item.on}`);
    }
  }
  problems.push(...zhProblems(picture.alt, `${where}的說明`));
  if (picture.alt && [...picture.alt.replace(/\s+/g, "")].length > ALT_MAX_LENGTH) problems.push(`${where}的說明超過 ${ALT_MAX_LENGTH} 字`);
  return problems;
}

/** 一篇短文 韓文與中文一行對一行 有標題就要有中文 填空最多一個括號 */
function passageProblems(passage: TopikPassage, type: TopikTypeId, at: string): string[] {
  const problems: string[] = [];
  if (!["text", "notice", "message"].includes(passage.form)) problems.push(`${at}：短文的樣子要是 text notice message`);
  if (passage.ko.length === 0 || passage.ko.length !== passage.zh.length) problems.push(`${at}：短文的韓文與中文要一行對一行`);
  if (passage.title !== undefined) {
    problems.push(...koProblems(passage.title, `${at}：短文的標題`));
    if (passage.titleZh === undefined) problems.push(`${at}：短文的標題沒有中文`);
  }
  if (passage.titleZh !== undefined) problems.push(...zhProblems(passage.titleZh, `${at}：短文標題的中文`));
  passage.ko.forEach((line, i) => problems.push(...koProblems(line, `${at}：短文第 ${i + 1} 行`)));
  passage.zh.forEach((line, i) => problems.push(...zhProblems(line, `${at}：短文第 ${i + 1} 行的中文`)));
  const blanks = passage.ko.join("\n").split(TOPIK_BLANK).length - 1;
  if (type === "read-blank" && blanks !== 1) problems.push(`${at}：填空的短文要剛好一個 ${TOPIK_BLANK}`);
  if (blanks > 1) problems.push(`${at}：短文最多一個 ${TOPIK_BLANK}`);
  return problems;
}

const pictureKey = (picture: TopikPicture) => JSON.stringify({ scene: picture.scene, rain: Boolean(picture.rain), items: picture.items });

function setProblems(set: TopikSet): string[] {
  const at = set.id;
  const problems: string[] = [];
  const type = findTopikType(set.type);
  if (!TOPIK_SET_ID.test(set.id)) problems.push(`${at}：id 格式不對`);
  if (!type) return [...problems, `${at}：題型 ${set.type} 不認得`];
  if (!set.id.startsWith(`${type.id}-`)) problems.push(`${at}：id 要用題型 ${type.id} 開頭`);
  if (set.questions.length !== type.perSet) problems.push(`${at}：${type.name}一組要 ${type.perSet} 題`);
  set.questions.forEach((question, i) => {
    if (question.id !== questionIdsOf(set)[i]) problems.push(`${at}：第 ${i + 1} 題的 id 要是 ${questionIdsOf(set)[i]}`);
  });
  if (type.section === "listen") {
    if (!set.script || set.script.length < LISTEN_LINES.min || set.script.length > LISTEN_LINES.max) problems.push(`${at}：聽力要有 ${LISTEN_LINES.min} 到 ${LISTEN_LINES.max} 句對話稿`);
    if (set.passage || set.questions.some((question) => question.passage)) problems.push(`${at}：聽力不放短文`);
    for (const [i, line] of (set.script ?? []).entries()) {
      if (line.who !== "w" && line.who !== "m") problems.push(`${at}：第 ${i + 1} 句說話的人要是 w 或 m`);
      problems.push(...koProblems(line.ko, `${at}：第 ${i + 1} 句的韓文`), ...zhProblems(line.zh, `${at}：第 ${i + 1} 句的中文`));
    }
  } else {
    if (set.script) problems.push(`${at}：閱讀不放對話稿`);
    // 第 57 58 題這種兩題各自一篇的 短文放在每一題上 題組不放
    if (set.passage) problems.push(...passageProblems(set.passage, type.id, at));
    for (const question of set.questions) {
      if (question.passage) problems.push(...passageProblems(question.passage, type.id, question.id));
      else if (!set.passage) problems.push(`${question.id}：閱讀要有短文`);
      if (question.passage && !question.words?.length) problems.push(`${question.id}：題目有自己的短文 生詞也要寫在這一題`);
    }
  }
  for (const word of set.words ?? []) problems.push(...koProblems(word.ko, `${at}：生詞`), ...zhProblems(word.zh, `${at}：生詞 ${word.ko} 的中文`));
  // 作答後要有詞可以查 第 4 輪抓到好幾組沒有生詞
  if (!set.words?.length && !set.questions.every((question) => question.words?.length)) problems.push(`${at}：題組沒有生詞`);
  // 兩題各自一篇時用題組的生詞 兩篇的詞會混在一起 第 2 輪盲審抓到的
  if (set.words && set.questions.every((question) => question.words)) problems.push(`${at}：每題都有自己的生詞 題組的生詞用不到`);
  for (const question of set.questions) {
    const where = `${question.id}`;
    for (const word of question.words ?? []) problems.push(...koProblems(word.ko, `${where}：生詞`), ...zhProblems(word.zh, `${where}：生詞 ${word.ko} 的中文`));
    if (type.ask === null && (!question.ask || !question.askZh)) problems.push(`${where}：${type.name}每題要寫韓文與中文的題目`);
    if (question.ask !== undefined) problems.push(...koProblems(question.ask, `${where}：題目`));
    if (question.askZh !== undefined) problems.push(...zhProblems(question.askZh, `${where}：題目的中文`));
    if (question.quote !== undefined || question.quoteZh !== undefined) problems.push(...koProblems(question.quote, `${where}：框起來的句子`), ...zhProblems(question.quoteZh, `${where}：框起來的句子的中文`));
    if (!Number.isInteger(question.answer) || question.answer < 1 || question.answer > 4) problems.push(`${where}：答案要是第 1 到第 4 個選項`);
    problems.push(...zhProblems(question.explain, `${where}：解說`));
    if (type.id === "listen-picture") {
      if (question.options) problems.push(`${where}：看圖題用 pictures 不用 options`);
      const pictures = question.pictures ?? [];
      if (pictures.length !== 4) problems.push(`${where}：看圖題要四張圖`);
      if (new Set(pictures.map(pictureKey)).size !== pictures.length) problems.push(`${where}：四張圖有一樣的`);
      if (new Set(pictures.map((picture) => picture.alt)).size !== pictures.length) problems.push(`${where}：四張圖的說明有一樣的`);
      pictures.forEach((picture, i) => problems.push(...pictureProblems(picture, `${where}：第 ${i + 1} 張圖`)));
    } else {
      if (question.pictures) problems.push(`${where}：只有看圖題用 pictures`);
      const options = question.options ?? [];
      if (options.length !== 4 || new Set(options.map((option) => option.replace(/\s+/g, ""))).size !== 4) problems.push(`${where}：選項要是四個不同的`);
      options.forEach((option, i) => problems.push(...koProblems(option, `${where}：第 ${i + 1} 個選項`)));
    }
  }
  return [...problems, ...reviewProblems(set.review, at)];
}

/** 組卷 題目照考卷的題型順序 兩題的組不拆開 每一科配分加起來 100 完整的卷子題號與配分照正式考卷 */
function paperProblems(paper: TopikPaper, sets: Map<string, { set: TopikSet; index: number }>): string[] {
  const at = `卷 ${paper.id}`;
  const problems: string[] = [];
  if (!TOPIK_PAPER_ID.test(paper.id)) problems.push(`${at}：id 格式不對`);
  if (paper.kind !== "full" && paper.kind !== "demo") problems.push(`${at}：kind 要是 full 或 demo`);
  if (!Number.isInteger(paper.minutes) || paper.minutes <= 0) problems.push(`${at}：分鐘要是正整數`);
  problems.push(...zhProblems(paper.title, `${at}：名稱`));
  if (paper.kind === "full") {
    if (paper.listen.length !== FULL_EXAM.listen || paper.read.length !== FULL_EXAM.read) problems.push(`${at}：完整的卷子是聽力 ${FULL_EXAM.listen} 題 閱讀 ${FULL_EXAM.read} 題`);
    if (paper.minutes !== FULL_EXAM.minutes) problems.push(`${at}：完整的卷子是 ${FULL_EXAM.minutes} 分鐘`);
  }
  const seen = new Set<string>();
  for (const section of ["listen", "read"] as const) {
    const entries = paper[section];
    const sum = entries.reduce((total, entry) => total + entry.points, 0);
    if (sum !== 100) problems.push(`${at}：${section === "listen" ? "聽力" : "閱讀"}的配分加起來是 ${sum} 不是 100`);
    let order = -1;
    entries.forEach((entry, i) => {
      const no = (section === "listen" ? 0 : paper.listen.length) + i + 1;
      const where = `${at} 第 ${no} 題 ${entry.q}`;
      const found = sets.get(entry.q);
      if (!found) return problems.push(`${where}：題庫裡沒有這一題`);
      const type = findTopikType(found.set.type)!;
      if (seen.has(entry.q)) problems.push(`${where}：重複了`);
      seen.add(entry.q);
      if (!Number.isInteger(entry.points) || entry.points <= 0) problems.push(`${where}：配分要是正整數`);
      if (type.section !== section) problems.push(`${where}：放錯科目`);
      if (typeOrder(type.id) < order) problems.push(`${where}：題型要照考卷的順序排`);
      order = Math.max(order, typeOrder(type.id));
      // 兩題的組 第一題後面接第二題
      if (found.index === 0 && found.set.questions.length === 2 && entries[i + 1]?.q !== questionIdsOf(found.set)[1]) problems.push(`${where}：同一組的第二題要接在後面`);
      if (found.index === 1 && entries[i - 1]?.q !== questionIdsOf(found.set)[0]) problems.push(`${where}：同一組的第一題要排在前面`);
      if (paper.kind === "full") {
        if (typeOfNumber(no)?.id !== type.id) problems.push(`${where}：第 ${no} 題要是${typeOfNumber(no)?.name ?? "別的題型"}`);
        if (entry.points !== TOPIK_POINTS[no - 1]) problems.push(`${where}：配分照正式考卷是 ${TOPIK_POINTS[no - 1]} 分`);
      }
    });
  }
  return problems;
}

/** 題目與考卷的格式 內容與 id 回傳問題的清單 空的就是通過 */
export function checkTopik(content: TopikContent, lock: string[]): string[] {
  const problems: string[] = [];
  const lockSet = new Set(lock);
  if (lockSet.size !== lock.length) problems.push("topik.lock 有重複的 id");
  const setIds = new Set<string>();
  const questions = new Map<string, { set: TopikSet; index: number }>();
  for (const set of content.sets) {
    if (setIds.has(set.id)) problems.push(`${set.id}：題組的 id 重複`);
    setIds.add(set.id);
    problems.push(...setProblems(set));
    set.questions.forEach((question, index) => {
      if (questions.has(question.id)) problems.push(`${question.id}：題目的 id 重複`);
      questions.set(question.id, { set, index });
      if (!lockSet.has(`q:${question.id}`)) problems.push(`${question.id}：沒有寫進 topik.lock`);
    });
  }
  const papers = new Set<string>();
  for (const paper of content.papers) {
    if (papers.has(paper.id)) problems.push(`卷 ${paper.id}：id 重複`);
    papers.add(paper.id);
    if (!lockSet.has(`paper:${paper.id}`)) problems.push(`卷 ${paper.id}：沒有寫進 topik.lock`);
    problems.push(...paperProblems(paper, questions));
  }
  const retiredQuestions = new Set(content.retired.questions);
  const retiredPapers = new Set(content.retired.papers);
  for (const id of retiredQuestions) {
    if (questions.has(id)) problems.push(`${id}：retired 了還在題庫裡`);
    if (!lockSet.has(`q:${id}`)) problems.push(`${id}：retired 的 id 不在 topik.lock`);
  }
  for (const id of retiredPapers) {
    if (papers.has(id)) problems.push(`卷 ${id}：retired 了還在`);
    if (!lockSet.has(`paper:${id}`)) problems.push(`卷 ${id}：retired 的 id 不在 topik.lock`);
  }
  for (const item of lock) {
    const [kind, id] = item.split(":");
    if (kind === "q" && id) {
      if (!questions.has(id) && !retiredQuestions.has(id)) problems.push(`${item}：在 topik.lock 裡卻不見了 拿掉的題目要標 retired`);
    } else if (kind === "paper" && id) {
      if (!papers.has(id) && !retiredPapers.has(id)) problems.push(`${item}：在 topik.lock 裡卻不見了 拿掉的考卷要標 retired`);
    } else problems.push(`${item}：topik.lock 只放 q: 與 paper: 開頭的 id`);
  }
  return problems;
}

/** 題目在哪裡出現 完整卷寫第幾題 */
function sourcesOf(content: TopikContent): Map<string, string> {
  const sources = new Map<string, string>();
  for (const paper of content.papers) {
    [...paper.listen, ...paper.read].forEach((entry, i) => {
      if (paper.kind === "full") sources.set(entry.q, `${paper.title} 第 ${i + 1} 題`);
    });
  }
  return sources;
}

/**
 * 給另一個 AI 盲審 一題一筆 照題目 id 排 quiz 只有題型 題目 選項 對話稿與短文的韓文 看圖題四張圖的說明
 * content 另外有答案 解說 中文翻譯與生詞 兩題一組的各自帶著同一段對話稿或短文
 */
export function topikForReview(content: TopikContent, kind: "quiz" | "content"): Record<string, unknown>[] {
  const sources = sourcesOf(content);
  const withZh = kind === "content";
  return content.sets
    .flatMap((set) => {
      const type = findTopikType(set.type)!;
      return set.questions.map((question) => ({ question, passage: question.passage ?? set.passage, words: question.words ?? set.words })).map(({ question, passage, words }) => ({
        id: question.id,
        set: set.id,
        source: sources.get(question.id) ?? "題型練習",
        type: `${type.section === "listen" ? "聽力" : "閱讀"} 第 ${type.from}–${type.to} 題 ${type.name}`,
        ask: question.ask ?? type.ask,
        askZh: question.askZh ?? type.askZh,
        ...(question.quote ? { quote: question.quote, ...(withZh ? { quoteZh: question.quoteZh } : {}) } : {}),
        ...(set.script ? { script: set.script.map((line) => ({ who: line.who === "w" ? "여" : "남", ko: line.ko, ...(withZh ? { zh: line.zh } : {}) })) } : {}),
        ...(passage ? { passage: { form: passage.form, ...(passage.title ? { title: passage.title, ...(withZh ? { titleZh: passage.titleZh } : {}) } : {}), ko: passage.ko, ...(withZh ? { zh: passage.zh } : {}) } } : {}),
        ...(question.options ? { options: question.options.map((option, i) => `${i + 1} ${option}`) } : {}),
        ...(question.pictures ? { pictures: question.pictures.map((picture, i) => `${i + 1} ${picture.alt}`) } : {}),
        ...(withZh ? { answer: question.answer, explain: question.explain, ...(words ? { words } : {}) } : {}),
      }));
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** 切成幾份給不同的 AI 一起審 每份題數差不多 同一組的兩題放在同一份 */
export function splitForReview<T extends { set: string }>(items: readonly T[], parts: number): T[][] {
  const chunks: T[][] = [];
  let start = 0;
  for (let part = 1; part <= parts; part++) {
    let end = part === parts ? items.length : Math.round((items.length * part) / parts);
    while (end < items.length && end > 0 && items[end].set === items[end - 1].set) end++;
    chunks.push(items.slice(start, end));
    start = end;
  }
  return chunks.filter((chunk) => chunk.length > 0);
}

export const REVIEW_TASKS = {
  quiz: "照 TOPIK I 的程度自己作答 每題寫出你選的答案 指出不只一個正確答案 沒有正確答案 超出 TOPIK I 程度或韓文不自然的地方",
  content: "檢查答案與解說對不對 韓文自不自然 中文翻譯是不是台灣用語而且翻得對 插圖的說明跟對話對不對得上 干擾選項會不會也算對",
} as const;
