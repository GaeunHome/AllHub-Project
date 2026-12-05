// TOPIK I 練習的形狀與規則 伺服器 畫面與內容檢查工具共用 內容在 content/topik.json
// 檢查工具用純 node 載入這個檔 除了型別不 import 別的檔

import type { LessonReview } from "./lesson-rules";

export type TopikSection = "listen" | "read";

export const SECTION_LABELS: Record<TopikSection, string> = { listen: "聽力", read: "閱讀" };

export type TopikTypeId =
  | "listen-reply"
  | "listen-next"
  | "listen-place"
  | "listen-topic"
  | "listen-picture"
  | "listen-match"
  | "listen-main"
  | "listen-long"
  | "read-topic"
  | "read-blank"
  | "read-notice"
  | "read-match"
  | "read-main"
  | "read-long";

/** from to 是正式考卷的題號 ask 是考卷上的韓文說明 長對話與長文每題自己寫 perSet 是一個題組幾題 tip 是解題方法 */
export type TopikType = { id: TopikTypeId; section: TopikSection; from: number; to: number; name: string; ask: string | null; askZh: string | null; perSet: 1 | 2; tip: string };

/** 照考卷的順序 進度表的 topik:<題型 id> 發出去就不改 */
export const TOPIK_TYPES: readonly TopikType[] = [
  { id: "listen-reply", section: "listen", from: 1, to: 4, name: "選適當的回答", ask: "물음을 듣고 알맞은 대답을 고르십시오.", askZh: "聽問題，選出適當的回答。", perSet: 1, tip: "問「是不是、有沒有」時，答案用 네 或 아니요 開頭，後面的內容也要對得上；問「什麼、哪裡、什麼時候」時，選回答那一點的。" },
  { id: "listen-next", section: "listen", from: 5, to: 6, name: "接下來的話", ask: "다음을 듣고 이어지는 말을 고르십시오.", askZh: "聽完選出接下來該說的話。", perSet: 1, tip: "先聽是在什麼場合說的：打招呼、道謝、道歉、告別、吃飯前後各有固定的回應。" },
  { id: "listen-place", section: "listen", from: 7, to: 10, name: "在哪裡", ask: "여기는 어디입니까?", askZh: "這裡是哪裡？", perSet: 1, tip: "抓那個地方才會出現的詞，例如 돈（錢）、통장（存摺）是銀行，표（票）、기차（火車）是車站。" },
  { id: "listen-topic", section: "listen", from: 11, to: 14, name: "在說什麼", ask: "무엇에 대해 말하고 있습니까?", askZh: "他們在說什麼？", perSet: 1, tip: "兩個人一直在說的那件事就是答案，選項是名詞，例如 날씨（天氣）、취미（興趣）、가족（家人）。" },
  { id: "listen-picture", section: "listen", from: 15, to: 16, name: "看圖選", ask: "다음 대화를 듣고 알맞은 그림을 고르십시오.", askZh: "聽對話，選出符合的圖。", perSet: 1, tip: "先看四張圖差在哪裡：誰拿著什麼、坐著還是站著、在室內還是戶外，聽的時候只對那個差別。" },
  { id: "listen-match", section: "listen", from: 17, to: 21, name: "與內容相符", ask: "다음을 듣고 대화 내용과 같은 것을 고르십시오.", askZh: "選出與對話內容相符的。", perSet: 1, tip: "先看選項，再邊聽邊刪掉說錯人、說錯時間或說錯動作的；男子做的事與女子做的事常被對調。" },
  { id: "listen-main", section: "listen", from: 22, to: 24, name: "主旨", ask: "다음을 듣고 여자의 중심 생각을 고르십시오.", askZh: "選出女子說話的主旨。", perSet: 1, tip: "主旨常在女子的最後一句，常帶 -아야/어야 해요、-는 게 좋아요、-고 싶어요 這類說法。" },
  { id: "listen-long", section: "listen", from: 25, to: 30, name: "長對話", ask: null, askZh: null, perSet: 2, tip: "一段話考兩題：一題問為什麼說或在說什麼，一題問細節。先看兩題的選項再聽。" },
  { id: "read-topic", section: "read", from: 31, to: 33, name: "在說什麼", ask: "무엇에 대한 이야기입니까?", askZh: "這是在說什麼？", perSet: 1, tip: "兩句話都在講的那件事就是答案，選項是名詞，例如 나이（年紀）、날씨（天氣）。" },
  { id: "read-blank", section: "read", from: 34, to: 39, name: "填空", ask: "( )에 들어갈 가장 알맞은 것을 고르십시오.", askZh: "選出最適合填進括號的。", perSet: 1, tip: "看括號前後：助詞、時間、因果都是線索，填進去整句要通順，意思也要對。" },
  { id: "read-notice", section: "read", from: 40, to: 42, name: "與內容不相符", ask: "다음을 읽고 맞지 않는 것을 고르십시오.", askZh: "閱讀下面的內容，選出與內容不相符的。", perSet: 1, tip: "公告、廣告、訊息這類短文，找出與內容不相符的選項。先看選項，再回到短文找時間、地點、數字對照。" },
  { id: "read-match", section: "read", from: 43, to: 45, name: "與內容相符", ask: "다음의 내용과 같은 것을 고르십시오.", askZh: "選出與內容相符的。", perSet: 1, tip: "每個選項都回到短文找對應的句子，換了說法但意思一樣的才對。" },
  { id: "read-main", section: "read", from: 46, to: 48, name: "主旨", ask: "다음을 읽고 중심 내용을 고르십시오.", askZh: "選出這段話的主旨。", perSet: 1, tip: "主旨常在最後一句，是寫的人的想法或打算；只說到一部分的細節不是主旨。" },
  { id: "read-long", section: "read", from: 49, to: 70, name: "長文", ask: null, askZh: null, perSet: 2, tip: "一篇考兩題：先看題目，填空題看括號前後的句子，內容題逐一回到文章對照。" },
];

const TYPE_BY_ID = new Map(TOPIK_TYPES.map((type) => [type.id, type]));

export const findTopikType = (id: string): TopikType | undefined => TYPE_BY_ID.get(id as TopikTypeId);

export const typeOrder = (id: TopikTypeId): number => TOPIK_TYPES.findIndex((type) => type.id === id);

/** 正式考卷的第幾題是哪一個題型 */
export const typeOfNumber = (no: number): TopikType | undefined => TOPIK_TYPES.find((type) => no >= type.from && no <= type.to);

// ---------- 內容的形狀 ----------

export type TopikSpeaker = "w" | "m";

export const SPEAKER_LABELS: Record<TopikSpeaker, string> = { w: "女子", m: "男子" };

/** 兩個人用同一個韓文語音 用音高分開 */
export const SPEAKER_PITCH: Record<TopikSpeaker, number> = { w: 1.25, m: 0.75 };

export type ScriptLine = { who: TopikSpeaker; ko: string; zh: string };

/** text 是一般的短文 notice 是公告與廣告 照考卷框起來 message 是手機訊息 ko 與 zh 一行對一行 titleZh 是標題的中文 */
export type PassageForm = "text" | "notice" | "message";
export type TopikPassage = { form: PassageForm; title?: string; titleZh?: string; ko: string[]; zh: string[] };

/** 填空的括號 短文與題目裡寫成這樣 */
export const TOPIK_BLANK = "( )";

/** 插圖的元件 人 東西 拿在手上或放在東西上的小物 at 是從左到右第幾格 */
export type PicturePerson = "man" | "woman";
export type PictureThing = "table" | "chair" | "shelf" | "bus" | "tree";
export type PictureProp = "book" | "phone" | "cup" | "umbrella" | "bag";
export type PicturePose = "stand" | "sit" | "walk";

export type PictureItem =
  | { el: PicturePerson; at: number; pose?: PicturePose; hold?: PictureProp; face?: "left" | "right" }
  | { el: PictureThing; at: number }
  | { el: PictureProp; at: number; on?: "table" | "shelf" };

/** 一張插圖 scene 是室內或戶外 rain 只有戶外 alt 是給報讀器的中文說明 */
export type TopikPicture = { scene: "indoor" | "outdoor"; rain?: boolean; items: PictureItem[]; alt: string };

export const PICTURE_SLOTS = 5;
export const PICTURE_PEOPLE: readonly PicturePerson[] = ["man", "woman"];
export const PICTURE_THINGS: readonly PictureThing[] = ["table", "chair", "shelf", "bus", "tree"];
export const PICTURE_PROPS: readonly PictureProp[] = ["book", "phone", "cup", "umbrella", "bag"];

/** 生詞 畫面在題目旁邊列出來 */
export type TopikWord = { ko: string; zh: string };

/**
 * 一題 answer 是第幾個選項 1 到 4 看圖題用 pictures 其他用 options ask 沒寫就用題型的 quote 是題目下面框起來的句子
 * quoteZh 是它的中文 作答後才看 passage 與 words 是第 57 58 題這種兩題各自一篇時這一題自己的短文與生詞
 */
export type TopikQuestion = { id: string; ask?: string; askZh?: string; quote?: string; quoteZh?: string; passage?: TopikPassage; words?: TopikWord[]; options?: string[]; pictures?: TopikPicture[]; answer: number; explain: string };

/** 一個題組 聽力有對話稿 閱讀有短文 長對話與長文一組兩題 words 是這一組的生詞 題目自己有的先用題目的 */
export type TopikSet = { id: string; type: TopikTypeId; script?: ScriptLine[]; passage?: TopikPassage; words?: TopikWord[]; questions: TopikQuestion[]; review?: LessonReview[] };

/** 組卷 照順序出 points 是那一題的配分 聽力與閱讀各加起來 100 */
export type PaperEntry = { q: string; points: number };
export type TopikPaper = { id: string; title: string; kind: "full" | "demo"; minutes: number; listen: PaperEntry[]; read: PaperEntry[] };

/** 題目與考卷的 id 發出去就不改 拿掉的放 retired 進度留著 */
export type TopikContent = { sets: TopikSet[]; papers: TopikPaper[]; retired: { questions: string[]; papers: string[] } };

export const TOPIK_SET_ID = /^(?:listen|read)-[a-z]+-\d{3}$/;
export const TOPIK_QUESTION_ID = /^(?:listen|read)-[a-z]+-\d{3}[ab]?$/;
/** 完整卷 full-NN 示範卷 demo-NN */
export const TOPIK_PAPER_ID = /^(?:full|demo)-\d{2}$/;

/** 題組裡每一題的 id 一題的組跟組同名 兩題的加 a b */
export const questionIdsOf = (set: Pick<TopikSet, "id" | "questions">): string[] => (set.questions.length === 1 ? [set.id] : set.questions.map((_, i) => `${set.id}${"ab"[i]}`));

// ---------- 考試 ----------

/** 正式考試 聽力 30 題 閱讀 40 題 一起 100 分鐘 */
export const FULL_EXAM = { listen: 30, read: 40, minutes: 100 } as const;

/** 迷你模擬考從題型練習的題庫抽 照正式考卷的比例分給各題型 */
export const MINI_PAPER_ID = "mini";
export const MINI_EXAM = { listen: 10, read: 10, minutes: 25 } as const;
export const MINI_PLAN: Record<TopikTypeId, number> = {
  "listen-reply": 1,
  "listen-next": 1,
  "listen-place": 1,
  "listen-topic": 1,
  "listen-picture": 1,
  "listen-match": 2,
  "listen-main": 1,
  "listen-long": 2,
  "read-topic": 1,
  "read-blank": 2,
  "read-notice": 1,
  "read-match": 1,
  "read-main": 1,
  "read-long": 4,
};

/** 一輪題型練習最多幾題 */
export const PRACTICE_SIZE = 10;

/** 正式考卷每題的配分 第 52 回與第 60 回的正解與配分表一樣 index 0 是第 1 題 */
export const TOPIK_POINTS: readonly number[] = [
  4, 4, 3, 3, 4, 3, 3, 3, 3, 4, 3, 3, 4, 3, 4, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 3, 4, 3, 4,
  2, 2, 2, 2, 2, 2, 3, 3, 2, 3, 3, 3, 3, 2, 3, 3, 3, 2, 2, 2, 3, 2, 2, 3, 2, 3, 3, 2, 2, 3, 2, 2, 2, 3, 2, 3, 3, 3, 3, 3,
];

/** 題數不是 30 40 的卷子平均分配 除不盡的多 1 分給後面的題目 */
export function evenPoints(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(100 / count);
  const extra = 100 - base * count;
  return Array.from({ length: count }, (_, i) => base + (i >= count - extra ? 1 : 0));
}

/** 總分 80 分以上 1 級 140 分以上 2 級 */
export const LEVEL_CUTS = { 1: 80, 2: 140 } as const;
export type TopikLevel = 0 | 1 | 2;

export const topikLevel = (total: number): TopikLevel => (total >= LEVEL_CUTS[2] ? 2 : total >= LEVEL_CUTS[1] ? 1 : 0);

export const levelLabel = (level: TopikLevel) => (level === 0 ? "未達 1 級" : `估計 ${level} 級`);

/** 一份作答 chosen 是每題選了第幾個 沒答是 0 */
export type SheetQuestion = { id: string; type: TopikTypeId; points: number; answer: number };
export type TypeRate = { type: TopikTypeId; right: number; total: number };
export type SheetScore = { listen: number; read: number; total: number; level: TopikLevel; wrong: string[]; byType: TypeRate[] };

export function scoreSheet(questions: readonly SheetQuestion[], chosen: Readonly<Record<string, number>>): SheetScore {
  const points = { listen: 0, read: 0 };
  const wrong: string[] = [];
  const rates = new Map<TopikTypeId, TypeRate>();
  for (const question of questions) {
    const right = chosen[question.id] === question.answer;
    const section = findTopikType(question.type)?.section ?? "listen";
    if (right) points[section] += question.points;
    else wrong.push(question.id);
    const rate = rates.get(question.type) ?? { type: question.type, right: 0, total: 0 };
    rates.set(question.type, { ...rate, right: rate.right + (right ? 1 : 0), total: rate.total + 1 });
  }
  const total = points.listen + points.read;
  return { ...points, total, level: topikLevel(total), wrong, byType: [...rates.values()].sort((a, b) => typeOrder(a.type) - typeOrder(b.type)) };
}

export const ratePercent = (rate: Pick<TypeRate, "right" | "total">) => (rate.total === 0 ? 0 : Math.round((rate.right * 100) / rate.total));

// ---------- 抽題 ----------

/** 有種子的亂數 迷你模擬考用網址上的種子抽 重新整理或回來繼續時是同一份 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const shuffled = <T>(items: readonly T[], random: () => number): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/** 題庫的一個題組 questions 是題目 id */
export type BankSet = { id: string; type: TopikTypeId; questions: string[] };

/** 一輪題型練習 題組打亂 兩題的組不拆開 最多 PRACTICE_SIZE 題 */
export function practiceRound(sets: readonly BankSet[], random: () => number): string[] {
  const picked: string[] = [];
  for (const set of shuffled(sets, random)) if (picked.length + set.questions.length <= PRACTICE_SIZE) picked.push(...set.questions);
  return picked;
}

/**
 * 迷你模擬考 每個題型照 MINI_PLAN 抽 題庫不夠的題型由同一科別的其他題目補
 * 照考卷的題型順序排 一科湊不到 10 題時回 null
 */
export function drawMini(bank: readonly BankSet[], seed: number): string[] | null {
  const random = seededRandom(seed);
  const result: string[] = [];
  for (const section of ["listen", "read"] as const) {
    const sets = bank.filter((set) => findTopikType(set.type)?.section === section);
    const need = MINI_EXAM[section];
    const chosen: BankSet[] = [];
    const count = () => chosen.reduce((sum, set) => sum + set.questions.length, 0);
    for (const type of TOPIK_TYPES.filter((item) => item.section === section)) {
      let quota = MINI_PLAN[type.id];
      for (const set of shuffled(
        sets.filter((item) => item.type === type.id),
        random,
      )) {
        if (set.questions.length > quota) continue;
        chosen.push(set);
        quota -= set.questions.length;
      }
    }
    for (const set of shuffled(
      sets.filter((item) => !chosen.includes(item)),
      random,
    )) {
      if (count() + set.questions.length <= need) chosen.push(set);
    }
    if (count() !== need) return null;
    const order = chosen.map((set, i) => ({ set, i })).sort((a, b) => typeOrder(a.set.type) - typeOrder(b.set.type) || a.i - b.i);
    result.push(...order.flatMap(({ set }) => set.questions));
  }
  return result;
}

// ---------- 倒數 ----------

/** 模擬考的時鐘 since 是開始走的時間 暫停時是 null 離開這一頁時暫停 回來接著走 */
export type ExamClock = { leftMs: number; since: number | null };

export const startClock = (totalMs: number, now: number): ExamClock => ({ leftMs: totalMs, since: now });

/** 裝置的時鐘往回調時不會多出時間 */
export function remainingMs(clock: ExamClock, now: number): number {
  if (clock.since === null) return Math.max(0, clock.leftMs);
  return Math.max(0, Math.min(clock.leftMs, clock.leftMs - (now - clock.since)));
}

export const pauseClock = (clock: ExamClock, now: number): ExamClock => ({ leftMs: remainingMs(clock, now), since: null });

export const resumeClock = (clock: ExamClock, now: number): ExamClock => (clock.since === null ? { leftMs: clock.leftMs, since: now } : clock);

export const isTimeUp = (clock: ExamClock, now: number) => remainingMs(clock, now) <= 0;

/** 剩下的時間 秒數無條件進位 一小時以上寫成 1:05:09 */
export function formatClock(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// ---------- 進度表 ----------

/**
 * korean_progress 的 item id 題型練習 topik:<題型> 存最近一次的答對率
 * 模擬考每題 topik:<卷>:<題目> 存最近一次選了第幾個 最高分 topik:<卷>:best-listen 與 best-read 由伺服器算
 */
export const typeItemId = (type: TopikTypeId) => `topik:${type}`;
export const answerItemId = (paper: string, question: string) => `topik:${paper}:${question}`;
export const bestItemId = (paper: string, section: TopikSection) => `topik:${paper}:best-${section}`;

export type TopikItemRef = { kind: "type"; type: TopikTypeId } | { kind: "answer"; paper: string; question: string } | { kind: "best"; paper: string; section: TopikSection };

export function parseTopikItem(item: string): TopikItemRef | null {
  const parts = item.split(":");
  if (parts[0] !== "topik") return null;
  if (parts.length === 2) return findTopikType(parts[1]) ? { kind: "type", type: parts[1] as TopikTypeId } : null;
  if (parts.length !== 3 || !(parts[1] === MINI_PAPER_ID || TOPIK_PAPER_ID.test(parts[1]))) return null;
  if (parts[2] === "best-listen" || parts[2] === "best-read") return { kind: "best", paper: parts[1], section: parts[2] === "best-listen" ? "listen" : "read" };
  return TOPIK_QUESTION_ID.test(parts[2]) ? { kind: "answer", paper: parts[1], question: parts[2] } : null;
}

export const isTopikItem = (item: string) => item.startsWith("topik:");
