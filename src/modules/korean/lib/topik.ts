import content from "./content/topik.json";
import {
  MINI_EXAM,
  MINI_PAPER_ID,
  drawMini,
  evenPoints,
  findTopikType,
  parseTopikItem,
  practiceRound,
  questionIdsOf,
  type BankSet,
  type SheetQuestion,
  type TopikContent,
  type TopikPaper,
  type TopikQuestion,
  type TopikSection,
  type TopikSet,
  type TopikTypeId,
  typeOrder,
} from "./topik-rules";

// 題目只在伺服器讀 頁面把要出的題目交給畫面 client 元件不能 import 這個檔

const CONTENT = content as TopikContent;

const TOPIK_SETS: readonly TopikSet[] = CONTENT.sets;
export const TOPIK_PAPERS: readonly TopikPaper[] = CONTENT.papers;

type Located = { set: TopikSet; question: TopikQuestion };

const QUESTIONS = new Map<string, Located>(TOPIK_SETS.flatMap((set) => questionIdsOf(set).map((id, i) => [id, { set, question: set.questions[i] }] as const)));
const PAPERS = new Map(TOPIK_PAPERS.map((paper) => [paper.id, paper]));

/** 完整卷的題目 考完整卷時才第一次看到 */
const FULL_PAPER_QUESTIONS = new Set(TOPIK_PAPERS.filter((paper) => paper.kind === "full").flatMap((paper) => [...paper.listen, ...paper.read].map((entry) => entry.q)));

/** 題庫 題型練習與迷你模擬考從這裡抽 不含完整卷的題目 */
export const TOPIK_BANK: readonly BankSet[] = TOPIK_SETS.map((set) => ({ id: set.id, type: set.type, questions: questionIdsOf(set) })).filter((set) => !set.questions.some((id) => FULL_PAPER_QUESTIONS.has(id)));
const BANK_QUESTIONS = new Set(TOPIK_BANK.flatMap((set) => set.questions));

export const findPaper = (id: string): TopikPaper | undefined => PAPERS.get(id);

/** 畫面上的一題 no 是這一份裡的題號 points 是配分 題型練習沒有配分 ownPassage 是第 57 58 題這種題目自己有短文的 */
export type TopikItem = {
  id: string;
  setId: string;
  type: TopikTypeId;
  section: TopikSection;
  no: number;
  points: number;
  ask: string;
  askZh: string;
  quote?: string;
  quoteZh?: string;
  script?: TopikSet["script"];
  passage?: TopikSet["passage"];
  ownPassage?: true;
  words?: TopikSet["words"];
  options?: string[];
  pictures?: TopikQuestion["pictures"];
  answer: number;
  explain: string;
};

function itemOf(id: string, no: number, points: number): TopikItem | null {
  const found = QUESTIONS.get(id);
  const type = found && findTopikType(found.set.type);
  if (!found || !type) return null;
  const { set, question } = found;
  const passage = question.passage ?? set.passage;
  const words = question.words ?? set.words;
  return {
    id,
    setId: set.id,
    type: set.type,
    section: type.section,
    no,
    points,
    ask: question.ask ?? type.ask ?? "",
    askZh: question.askZh ?? type.askZh ?? "",
    ...(question.quote ? { quote: question.quote, quoteZh: question.quoteZh ?? "" } : {}),
    ...(set.script ? { script: set.script } : {}),
    ...(passage ? { passage } : {}),
    ...(question.passage ? { ownPassage: true as const } : {}),
    ...(words ? { words } : {}),
    ...(question.options ? { options: question.options } : {}),
    ...(question.pictures ? { pictures: question.pictures } : {}),
    answer: question.answer,
    explain: question.explain,
  };
}

const itemsOf = (entries: { q: string; points: number }[]): TopikItem[] => entries.flatMap((entry, i) => itemOf(entry.q, i + 1, entry.points) ?? []);

/** 一輪題型練習 在伺服器抽好再交給畫面 hydration 才對得上 */
export function practiceItems(type: TopikTypeId, random: () => number = Math.random): TopikItem[] {
  const ids = practiceRound(
    TOPIK_BANK.filter((set) => set.type === type),
    random,
  );
  return itemsOf(ids.map((q) => ({ q, points: 0 })));
}

/** 一份考卷照組卷的順序 聽力在前 題號接著編 */
export function paperItems(paper: TopikPaper): TopikItem[] {
  return itemsOf([...paper.listen, ...paper.read]);
}

/** 迷你模擬考 每題 10 分 */
export function miniQuestionIds(seed: number): string[] | null {
  return drawMini(TOPIK_BANK, seed);
}

/** 照考卷的題型順序 同一個題型照 id 排 交卷前後與另一台裝置看都是同樣的順序 */
export function miniItems(ids: readonly string[]): TopikItem[] {
  const known = ids.flatMap((id) => {
    const found = QUESTIONS.get(id);
    return found ? [{ id, type: found.set.type }] : [];
  });
  known.sort((a, b) => typeOrder(a.type) - typeOrder(b.type) || a.id.localeCompare(b.id));
  const listen = known.filter((entry) => findTopikType(entry.type)?.section === "listen");
  const read = known.filter((entry) => findTopikType(entry.type)?.section === "read");
  const points = [...evenPoints(listen.length), ...evenPoints(read.length)];
  return itemsOf([...listen, ...read].map((entry, i) => ({ q: entry.id, points: points[i] })));
}

export const miniAvailable = (): boolean => miniQuestionIds(1) !== null;

/** 迷你模擬考的種子 放在網址上 */
const MINI_SEED_MAX = 2_000_000_000;
// 種子只決定抽哪些題 用 Web Crypto 一樣簡單 程式掃描也不會當成不安全的亂數
const cryptoRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export const newMiniSeed = (random: () => number = cryptoRandom) => Math.floor(random() * MINI_SEED_MAX) + 1;
export const parseMiniSeed = (value: unknown): number | null => {
  const seed = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(seed) && seed >= 1 && seed <= MINI_SEED_MAX ? seed : null;
};

/** 計分用的形狀 伺服器與畫面共用 scoreSheet */
export const sheetOf = (items: readonly TopikItem[]): SheetQuestion[] => items.map((item) => ({ id: item.id, type: item.type, points: item.points, answer: item.answer }));

/** 這些題目都有盲審紀錄 標題旁的 i 圓圈才寫盲審 */
export function reviewedAll(items: readonly Pick<TopikItem, "setId">[]): boolean {
  const sets = new Set(items.map((item) => item.setId));
  return sets.size > 0 && [...sets].every((id) => TOPIK_SETS.find((set) => set.id === id)?.review?.length);
}

export const topikNote = (reviewed: boolean) => `題目由 AI 撰寫${reviewed ? " 經另一個 AI 盲審" : ""} 不是考古題 有錯請回報站長`;

/** 這一題在不在這份卷子裡 迷你模擬考是題庫裡的任何一題 */
function inPaper(paper: string, question: string): boolean {
  if (paper === MINI_PAPER_ID) return BANK_QUESTIONS.has(question);
  const found = PAPERS.get(paper);
  return found !== undefined && [...found.listen, ...found.read].some((entry) => entry.q === question);
}

/** 進度只收現在有的題型 考卷與題目 最高分由伺服器自己算 不收瀏覽器送的 */
export function isKnownTopikItem(item: string): boolean {
  const ref = parseTopikItem(item);
  if (!ref) return false;
  if (ref.kind === "type") return TOPIK_BANK.some((set) => set.type === ref.type);
  return ref.kind === "answer" && inPaper(ref.paper, ref.question);
}

/** 一次模擬考的作答 chosen 是每題選了第幾個 0 是沒答 */
export type MockAttempt = { paper: string; chosen: Record<string, number> };

/**
 * 交卷的作答要剛好是那一份的每一題 迷你模擬考是題庫裡聽力與閱讀各 10 題 不對就整份不收
 * 回傳這一份的題目 伺服器照它重算分數
 */
export function attemptItems(attempt: MockAttempt): TopikItem[] | null {
  const ids = Object.keys(attempt.chosen);
  if (!Object.values(attempt.chosen).every((value) => Number.isInteger(value) && value >= 0 && value <= 4)) return null;
  if (attempt.paper === MINI_PAPER_ID) {
    if (!ids.every((id) => BANK_QUESTIONS.has(id))) return null;
    const items = miniItems(ids);
    const count = (section: TopikSection) => items.filter((item) => item.section === section).length;
    return count("listen") === MINI_EXAM.listen && count("read") === MINI_EXAM.read ? items : null;
  }
  const paper = PAPERS.get(attempt.paper);
  if (!paper) return null;
  const items = paperItems(paper);
  return ids.length === items.length && items.every((item) => item.id in attempt.chosen) ? items : null;
}

