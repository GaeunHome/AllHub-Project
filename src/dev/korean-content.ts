// 整理韓文學習的詞庫 原始檔放在 repo 外面 路徑當參數 只讀不執行
// 用純 node 執行 相對路徑寫 .ts 型別一律 import type 用法見 docs/development.md

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { GrammarItem, Lesson, LessonContent, LessonReview } from "../modules/korean/lib/lesson-rules.ts";
import type { ShadowContent } from "../modules/korean/lib/shadowing-rules.ts";
import type { VocabEntry, VocabExample, VocabIndex, VocabLevel } from "../modules/korean/lib/vocab.ts";
import { SIMPLIFIED_CHARS } from "./korean-simplified.ts";
import { REVIEW_TASKS, checkTopik, readTopik, readTopikLock, splitForReview, topikForReview } from "./korean-topik.ts";
import { checkWriting, readWriting, readWritingLock, writingForReview } from "./korean-writing.ts";

export const CONTENT_DIR = fileURLToPath(new URL("../modules/korean/lib/content/", import.meta.url));
const VOCAB_DIR = join(CONTENT_DIR, "vocab");
const LOCK_FILE = join(CONTENT_DIR, "ids.lock");
const LESSONS_FILE = join(CONTENT_DIR, "lessons.json");
const GRAMMAR_FILE = join(CONTENT_DIR, "grammar.json");
const LESSON_LOCK_FILE = join(CONTENT_DIR, "lessons.lock");
const SHADOWING_FILE = join(CONTENT_DIR, "shadowing.json");
/** 一個檔大約這麼多詞 打開複習頁只載入要用的那幾個檔 */
const FILE_SIZE = 200;
const MAX_EXAMPLE_LENGTH = 40;
const MAX_MEANING_LENGTH = 24;

// 詞表的品詞代號換成辭典的寫法 보 是補助用言 動詞與形容詞都有
const LIST_POS: Record<string, string[]> = {
  명: ["명사"],
  동: ["동사"],
  형: ["형용사"],
  부: ["부사"],
  대: ["대명사"],
  수: ["수사"],
  관: ["관형사"],
  감: ["감탄사"],
  의: ["의존 명사", "명사"],
  보: ["보조 동사", "보조 형용사"],
  고: ["명사"],
  불: ["부사", "감탄사"],
};

/** 卡片上寫的詞性 */
export const POS_LABELS: Record<string, string> = {
  명사: "名詞",
  동사: "動詞",
  형용사: "形容詞",
  부사: "副詞",
  대명사: "代名詞",
  수사: "數詞",
  관형사: "冠形詞",
  감탄사: "感嘆詞",
  "의존 명사": "依存名詞",
  "보조 동사": "輔助動詞",
  "보조 형용사": "輔助形容詞",
  "고유 명사": "專有名詞",
};

// 同形詞的編號詞表照標準國語大辭典 辭典自己另編 對不出來的或詞性跟辭典不同的由人看過指定
// key 是詞表的詞與詞性 空字串是辭典裡沒有詞表要的那個意思 不收
const MANUAL_MATCH: Record<string, string> = {
  "거01/대": "",
  "일07/의": "62598",
  "들다04/동": "57293",
  "타다02/동": "17160",
  "분08/의": "70891",
  "살04/의": "67887",
  "달05/의": "60490",
  "달러/의": "26828",
  "달러/명": "57291",
  "술06/의": "83166",
  "뛰다01/동": "65532",
  "뛰다02/동": "74124",
  "등04/의": "49990",
  "등05/의": "49992",
  "강하다02/형": "64002",
  "열리다01/동": "14091",
  "열리다02/동": "74352",
  "빠지다01/동": "66637",
  "빠지다02/동": "71273",
  "달리다01/동": "61300",
  "달리다04/동": "66321",
  "돌02/명": "62589",
  "불리다04/동": "74180",
  "그리02/부": "36302",
  "뜨다01/동": "66028",
  "뜨다05/동": "62313",
  "고장01/명": "17308",
  "고장11/명": "18856",
  "벌어지다02/동": "62090",
  "지다02/동": "62496",
  "지다03/동": "63606",
  "지다05/동": "62316",
  "채우다03/동": "71467",
  "붓다02/동": "62054",
  "끼다02/동": "73961",
  "끼다03/동": "61097",
  "가지01/명": "59919",
  "차다02/동": "71365",
  "신02/명": "65327",
  "깨다02/동": "63406",
  "수학03/명": "",
  "수학05/명": "64718",
  "김03/명": "45119",
  "뵈다01/동": "65573",
  "뵈다02/동": "62814",
  "강도06/명": "91524",
  "금06/명": "36547",
  "회화05/명": "73245",
  "팬01/명": "71314",
  "팬03/명": "71315",
  "파리/고": "",
  "얘03/불": "",
  "줄04/의": "91870",
  "낡다01/형": "36846",
  "오래되다/동": "89515",
  "잘생기다/형": "24881",
  // C 級 2026-12-11 由另一個 AI 照詞表的詞性 解釋與標準國語大辭典的編號挑的
  "대입01/명": "",
  "치다10/동": "28131",
  "만01/의": "50295",
  "놈01/의": "74193",
  "차다01/동": "37227",
  "이04/의": "71124",
  "꼴01/명": "14182",
  "쓰이다03/동": "16700",
  "눈길01/명": "45036",
  "마련/의": "14616",
  "거두다/동": "16280",
  "아니하다/보": "71286",
  "실리다01/동": "14085",
  "타다01/동": "91122",
  "잠기다02/동": "24858",
  "짜다01/동": "37053",
  "뒤지다02/동": "14998",
  "예01/명": "14128",
  "날리다02/동": "16346",
  "판01/의": "71317",
  "새다01/동": "16231",
  "딱02/부": "28104",
  "베다02/동": "14464",
  "볼01/명": "25678",
  "간01/명": "16203",
  "말리다02/동": "14628",
  "놀리다01/동": "28322",
  "미스03/명": "15427",
  "밀리다01/동": "15786",
  "띄우다02/동": "14473",
  "바퀴01/의": "15819",
  "안기다01/동": "14879",
  "찍히다02/동": "37218",
  "판01/명": "71309",
  "묻히다01/동": "15725",
  "치다05/동": "28128",
  "벌03/명": "14447",
  "걷다03/동": "15920",
  "말다01/동": "14626",
  "매01/명": "15944",
  "타다04/동": "91124",
  "바퀴01/명": "15443",
  "담01/명": "28390",
  "익히다01/동": "24971",
  "외침01/명": "26616",
  "가려지다/동": "15320",
  "김04/의": "45120",
  "들이마시다02/동": "15070",
  "치다01/동": "28127",
  "쪽03/의": "71734",
  "턱04/의": "71476",
  "개다01/동": "15732",
  "자01/명": "24755",
  "대01/명": "14734",
  "씻기다01/동": "16745",
  "코트03/명": "28163",
  "지우다05/동": "27934",
  "달다04/동": "28379",
  "미역02/명": "15429",
  "채09/의": "71819",
  "대06/의": "39567",
  "다지다/동": "28354",
  "무리08/명": "15326",
  "닥치다01/동": "28360",
  "무리01/명": "15325",
  "일자05/명": "24567",
  "감다03/동": "16274",
  "잠자리01/명": "24848",
  "강도05/명": "14785",
  "채08/의": "71486",
  "대01/의": "39302",
  "묵다01/동": "15532",
  "장수01/명": "24845",
  "튀기다01/동": "82375",
  "김01/명": "32542",
  "수02/명": "15614",
  "뜨다03/동": "14456",
  "묵다02/동": "15405",
  "만세04/명": "15811",
  "금02/명": "37199",
  "재우다01/동": "24937",
  "잠자리02/명": "24627",
};

const LEVEL_RANK: Record<string, number> = { 초급: 0, 중급: 1, 고급: 2 };
const NO_EQUIVALENT = "(无对应词汇)";
const PARTICLES = ["", "은", "는", "이", "가", "을", "를", "에", "에서", "도", "의", "으로", "로", "와", "과", "하고", "만", "까지", "부터", "보다", "에게", "께", "이에요", "예요", "입니다", "이다", "야", "이야"];

type ListWord = { rank: number; word: string; ko: string; homonym: number | null; pos: string; gloss: string; level: VocabLevel };
type Sense = { zh: string; zhDef: string; def: string; examples: string[] };
type DictEntry = { code: string; ko: string; pos: string; homonym: number; level: string; origin: string; pron: string; senses: Sense[] };
type Sentence = { id: number; ko: string; zh: string; by: string };

/** extract 的結果 給 AI 轉繁體與挑例句 之後 build 照它產生詞庫 */
export type WorkWord = {
  key: string;
  list: ListWord;
  status: "ok" | "no-match" | "no-zh";
  ambiguous: boolean;
  alternatives?: { code: string; homonym: number; level: string; zh: string; def: string }[];
  entry?: DictEntry;
  meaning?: string[];
  tatoeba: Sentence[];
};

/** AI 轉好的中文 key 是 w:<詞條編號> ex 是挑中的例句 k0 是辭典第一句 t<id> 是 Tatoeba */
export type ZhResult = Record<string, { zh: string; ex: { pick: string; zh: string } | null }>;

// ---------- 讀原始檔 ----------

/** 詞表的文字檔是 CP949 欄位是 順位 詞 詞性 解釋 等級 */
export function parseWordList(bytes: Uint8Array): ListWord[] {
  const text = new TextDecoder("euc-kr").decode(bytes);
  return text
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split("\t"))
    .filter((cols) => cols.length >= 5 && /^[ABC]/.test(cols[4].trim()))
    .map(([rank, word, pos, gloss, level], line) => {
      const m = /^(.*?)(\d+)?$/.exec(word.trim())!;
      // 專有名詞沒有頻率順位 排在同一級的最後
      const order = /^\d+$/.test(rank.trim()) ? Number(rank) : 100_000 + line;
      // CP949 的漢字有些解成相容漢字 NFKC 換回一般的字才比得到辭典
      return { rank: order, word: word.trim(), ko: m[1], homonym: m[2] ? Number(m[2]) : null, pos: pos.trim(), gloss: gloss.trim().normalize("NFKC"), level: level.trim()[0] as VocabLevel };
    });
}

type Feat = { att: string; val: string };
const listOf = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const featMap = (feat: Feat | Feat[] | undefined): Record<string, string> => Object.fromEntries(listOf(feat).map((f) => [f.att, f.val]));

type RawEntry = { val: string; feat: Feat | Feat[]; Lemma?: { feat: Feat | Feat[] } | { feat: Feat | Feat[] }[]; WordForm?: { feat: Feat | Feat[] } | { feat: Feat | Feat[] }[]; Sense?: RawSense | RawSense[] };
type RawSense = { feat?: Feat | Feat[]; Equivalent?: { feat: Feat[] }[]; SenseExample?: { feat: Feat | Feat[] } | { feat: Feat | Feat[] }[] };

/** 有異體字時 Lemma 是陣列 */
const lemmaOf = (raw: RawEntry) => listOf(raw.Lemma).map((lemma) => featMap(lemma.feat)).find((f) => f.writtenForm)?.writtenForm;

function toEntry(raw: RawEntry): DictEntry {
  const f = featMap(raw.feat);
  const form = listOf(raw.WordForm).map((w) => featMap(w.feat)).find((w) => w.type === "발음" && w.pronunciation);
  const senses = listOf(raw.Sense).map((sense) => {
    const chinese = listOf(sense.Equivalent).map((e) => featMap(e.feat)).find((e) => e.language === "중국어");
    const examples = listOf(sense.SenseExample)
      .map((example) => listOf(example.feat))
      .filter((feats) => feats.some((x) => x.att === "type" && x.val === "문장"))
      .map((feats) => (feats.find((x) => x.att === "example")?.val ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    return { zh: chinese?.lemma?.trim() ?? "", zhDef: chinese?.definition?.trim() ?? "", def: featMap(sense.feat).definition ?? "", examples };
  });
  return {
    code: raw.val,
    ko: lemmaOf(raw) ?? "",
    pos: f.partOfSpeech ?? "",
    homonym: Number(f.homonym_number ?? 0),
    level: f.vocabularyLevel ?? "",
    origin: f.origin ?? "",
    pron: (form?.pronunciation ?? "").replace(/ː/g, ""),
    senses,
  };
}

/** 辭典很大 一次讀一個檔 只留詞表裡有的詞 */
function readDictionary(dir: string, wanted: Set<string>): Map<string, DictEntry[]> {
  const found = new Map<string, DictEntry[]>();
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    const data = JSON.parse(readFileSync(join(dir, name), "utf8")) as { LexicalResource: { Lexicon: { LexicalEntry: RawEntry[] } } };
    for (const raw of data.LexicalResource.Lexicon.LexicalEntry) {
      const f = featMap(raw.feat);
      const ko = lemmaOf(raw);
      if (!ko || !wanted.has(ko) || f.lexicalUnit !== "단어") continue;
      found.set(ko, [...(found.get(ko) ?? []), toEntry(raw)]);
    }
  }
  return found;
}

/** 有中文翻譯的韓文句子 一句有好幾個翻譯時用第一個 */
function readTatoeba(dir: string): Sentence[] {
  const rows = (file: string) =>
    readFileSync(join(dir, file), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t"));
  const chinese = new Map(rows("cmn_sentences_detailed.tsv").map((cols) => [Number(cols[0]), cols[2]]));
  const links = new Map<number, number>();
  for (const [kor, cmn] of rows("kor-cmn_links.tsv")) if (!links.has(Number(kor)) && chinese.has(Number(cmn))) links.set(Number(kor), Number(cmn));
  return rows("kor_sentences_detailed.tsv").flatMap(([id, , ko, by]) => {
    const target = links.get(Number(id));
    return target === undefined ? [] : [{ id: Number(id), ko: ko.trim(), zh: chinese.get(target)!.trim(), by: by && by !== "\\N" ? by : "" }];
  });
}

// ---------- 對詞表與辭典 ----------

const hasChinese = (sense: Sense) => sense.zh !== "" && sense.zh !== NO_EQUIVALENT;
const hanjaOf = (gloss: string) => gloss.replace(/[^一-鿿]/g, "");

/** 先比漢字 再比詞性是不是最貼近的那個 再比辭典的等級 最後照同形詞的編號 */
function rankCandidates(word: ListWord, candidates: DictEntry[]): DictEntry[] {
  const hanja = hanjaOf(word.gloss);
  const posOrder = LIST_POS[word.pos] ?? [];
  const score = (entry: DictEntry) => [hanja && entry.origin.includes(hanja) ? 0 : 1, posOrder.indexOf(entry.pos), LEVEL_RANK[entry.level] ?? 3, entry.senses.some(hasChinese) ? 0 : 1, entry.homonym];
  return [...candidates].sort((a, b) => {
    const [x, y] = [score(a), score(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  });
}

/** 中文意思 第一個義項 不夠兩個詞時接第二個 最多三個 */
function meaningOf(entry: DictEntry): string[] {
  const words: string[] = [];
  for (const sense of entry.senses.filter(hasChinese).slice(0, 2)) {
    if (words.length >= 2) break;
    for (const word of sense.zh.split(/[，,;；]/).map((w) => w.trim())) if (word && !words.includes(word) && words.length < 3) words.push(word);
  }
  return words;
}

function matchTatoeba(word: ListWord, sentences: Sentence[]): Sentence[] {
  const verbLike = word.ko.endsWith("다") && ["동", "형", "보"].includes(word.pos);
  const stem = word.ko.slice(0, -1);
  const fits = (sentence: Sentence) => {
    if (sentence.ko.length > 30 || sentence.ko.length < 4) return false;
    if (verbLike) return stem.length >= 1 && sentence.ko.includes(stem);
    return sentence.ko
      .split(/\s+/)
      .map((token) => token.replace(/[.,!?。…"'~]/g, ""))
      .some((token) => token.startsWith(word.ko) && PARTICLES.includes(token.slice(word.ko.length)));
  };
  return sentences
    .filter(fits)
    .sort((a, b) => a.ko.length - b.ko.length || a.id - b.id)
    .slice(0, 3);
}

/** 別的等級已經發出去的詞條編號 同一個詞條只能是一張卡 */
export function codesOfOtherLevels(index: VocabIndex, level: VocabLevel): Set<string> {
  const prefix = `${level.toLowerCase()}-`;
  return new Set(
    Object.entries(index.files)
      .filter(([name]) => !name.startsWith(prefix))
      .flatMap(([, ids]) => ids.map((id) => id.slice("w:".length))),
  );
}

/** taken 是別的等級用掉的詞條 同形詞不會再對到它 */
export function extract(listFile: string, dictDir: string, tatoebaDir: string, level: VocabLevel, taken: ReadonlySet<string> = new Set()): WorkWord[] {
  const words = parseWordList(readFileSync(listFile)).filter((word) => word.level === level);
  const dictionary = readDictionary(dictDir, new Set(words.map((word) => word.ko)));
  const sentences = readTatoeba(tatoebaDir);
  const used = new Set<string>(taken);
  const sorted = [...words].sort((a, b) => (a.homonym ?? 0) - (b.homonym ?? 0) || a.rank - b.rank);
  const results = new Map<ListWord, WorkWord>();
  for (const word of sorted) {
    const key = `${word.word}/${word.pos}`;
    const manual = MANUAL_MATCH[key];
    const fits = (entry: DictEntry) => (manual !== undefined ? entry.code === manual : (LIST_POS[word.pos] ?? []).includes(entry.pos));
    const candidates = (dictionary.get(word.ko) ?? []).filter((entry) => fits(entry) && !used.has(entry.code));
    const ranked = manual !== undefined ? candidates : rankCandidates(word, candidates);
    const entry = ranked[0];
    if (!entry) {
      results.set(word, { key, list: word, status: "no-match", ambiguous: false, tatoeba: [] });
      continue;
    }
    used.add(entry.code);
    const second = ranked[1];
    const ambiguous = second !== undefined && second.level === entry.level && !hanjaOf(word.gloss);
    const alternatives = ambiguous ? ranked.map((c) => ({ code: c.code, homonym: c.homonym, level: c.level, zh: c.senses.find(hasChinese)?.zh ?? "", def: c.senses[0]?.def ?? "" })) : undefined;
    const meaning = meaningOf(entry);
    const status = meaning.length === 0 ? "no-zh" : "ok";
    results.set(word, { key, list: word, status, ambiguous, alternatives, entry, meaning, tatoeba: status === "ok" ? matchTatoeba(word, sentences) : [] });
  }
  return words.map((word) => results.get(word)!).sort((a, b) => a.list.rank - b.list.rank);
}

// ---------- 產生詞庫 ----------

const chunkName = (level: VocabLevel, index: number) => `${level.toLowerCase()}-${String(index + 1).padStart(3, "0")}`;

function exampleOf(word: WorkWord, pick: { pick: string; zh: string } | null): VocabExample | undefined {
  if (!pick || !word.entry) return undefined;
  if (pick.pick.startsWith("t")) {
    const sentence = word.tatoeba.find((s) => `t${s.id}` === pick.pick);
    if (!sentence) throw new Error(`${word.key} 的例句 ${pick.pick} 不在候選裡`);
    return { ko: sentence.ko, zh: pick.zh, src: `tatoeba:${sentence.id}`, ...(sentence.by ? { by: sentence.by } : {}) };
  }
  const index = Number(pick.pick.slice(1));
  const ko = word.entry.senses.filter(hasChinese)[0]?.examples[index];
  if (!ko) throw new Error(`${word.key} 的例句 ${pick.pick} 不在候選裡`);
  return { ko, zh: pick.zh, src: "krdict" };
}

export function buildEntries(work: WorkWord[], zh: ZhResult): VocabEntry[] {
  return work.flatMap((word) => {
    if (word.status !== "ok" || !word.entry) return [];
    const id = `w:${word.entry.code}`;
    const result = zh[id];
    if (!result) throw new Error(`${id}（${word.key}）還沒有中文`);
    const hanja = /^[一-鿿]+$/.test(word.entry.origin) ? word.entry.origin : undefined;
    const ex = exampleOf(word, result.ex);
    return [{ id, ko: word.entry.ko, pos: POS_LABELS[word.entry.pos] ?? word.entry.pos, zh: result.zh, pron: word.entry.pron || word.entry.ko, ...(hanja ? { hanja } : {}), level: word.list.level, ...(ex ? { ex } : {}) }];
  });
}

export function readLock(): string[] {
  if (!existsSync(LOCK_FILE)) return [];
  return readFileSync(LOCK_FILE, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export function readIndex(): VocabIndex {
  const file = join(VOCAB_DIR, "index.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as VocabIndex) : { files: {}, retired: [] };
}

/** 一個等級整批換掉 原本有現在沒有的 id 改成 retired 不刪 進度留著 */
export function writeLevel(level: VocabLevel, entries: VocabEntry[]): void {
  mkdirSync(VOCAB_DIR, { recursive: true });
  const index = readIndex();
  const prefix = `${level.toLowerCase()}-`;
  const before = Object.entries(index.files).filter(([name]) => name.startsWith(prefix)).flatMap(([, ids]) => ids);
  const now = new Set(entries.map((entry) => entry.id));
  const retired = [...new Set([...index.retired, ...before.filter((id) => !now.has(id))])].filter((id) => !now.has(id));
  const files: Record<string, string[]> = Object.fromEntries(Object.entries(index.files).filter(([name]) => !name.startsWith(prefix)));
  for (let i = 0; i * FILE_SIZE < entries.length; i++) {
    const chunk = entries.slice(i * FILE_SIZE, (i + 1) * FILE_SIZE);
    const name = chunkName(level, i);
    writeFileSync(join(VOCAB_DIR, `${name}.json`), `${JSON.stringify(chunk, null, 1)}\n`);
    files[name] = chunk.map((entry) => entry.id);
  }
  const ordered = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(VOCAB_DIR, "index.json"), `${JSON.stringify({ files: ordered, retired }, null, 1)}\n`);
  writeLoaders(Object.keys(ordered));
  const lock = readLock();
  const added = [...now].filter((id) => !lock.includes(id));
  const header = "# 韓文學習發出去的卡片 id 只增不減 不能重用 由 src/dev/korean-content.ts 維護";
  writeFileSync(LOCK_FILE, [header, ...lock, ...added].join("\n") + "\n");
}

function writeLoaders(names: string[]): void {
  // 產生的是程式碼 寫成字串時拆開 架構測試才不會當成這個檔的 import
  const lines = names.map((name) => `  "${name}": () => entries(${"import"}("./${name}.json")),`);
  const source = [
    "// 由 src/dev/korean-content.ts 產生 不要手改",
    "// 每個檔是一個獨立的 chunk 寫成字面的路徑打包工具才找得到",
    "",
    `import type { VocabEntry } ${"from"} "../../vocab";`,
    "",
    "/** JSON 的型別推不出詞性與等級的字面值 這裡統一當成詞庫的型別 內容由 check 檢查 */",
    "const entries = (chunk: Promise<{ default: unknown }>) => chunk.then((loaded) => loaded.default as VocabEntry[]);",
    "",
    "export const VOCAB_LOADERS: Record<string, () => Promise<VocabEntry[]>> = {",
    ...lines,
    "};",
    "",
  ].join("\n");
  writeFileSync(join(VOCAB_DIR, "loaders.ts"), source);
}

// ---------- 檢查 ----------

const HANGUL_TEXT = /^[가-힣ㄱ-ㆎ0-9A-Za-z\s.,!?~'"…:;()\-%]+$/u;

export function simplifiedIn(text: string): string[] {
  return [...new Set([...text].filter((ch) => SIMPLIFIED_CHARS.has(ch)))];
}

/** 詞庫的格式與內容 回傳問題的清單 空的就是通過 */
export function checkVocab(index: VocabIndex, files: Record<string, VocabEntry[]>, lock: string[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const lockSet = new Set(lock);
  if (lockSet.size !== lock.length) problems.push("ids.lock 有重複的 id");
  for (const [name, ids] of Object.entries(index.files)) {
    const entries = files[name];
    if (!entries) {
      problems.push(`${name}.json 不存在`);
      continue;
    }
    if (entries.map((entry) => entry.id).join() !== ids.join()) problems.push(`${name}.json 的 id 跟 index.json 對不上`);
    for (const entry of entries) {
      const at = `${name} ${entry.id} ${entry.ko}`;
      if (!/^w:(\d+|x[0-9a-f]{10})$/.test(entry.id)) problems.push(`${at}：id 格式不對`);
      if (entry.id.length > 40) problems.push(`${at}：id 超過 40 字`);
      if (seen.has(entry.id)) problems.push(`${at}：id 重複`);
      seen.add(entry.id);
      if (!lockSet.has(entry.id)) problems.push(`${at}：沒有寫進 ids.lock`);
      if (!/^[가-힣 ]+$/.test(entry.ko)) problems.push(`${at}：韓文欄有韓文字母以外的字`);
      if (!/^[가-힣 ]+$/.test(entry.pron)) problems.push(`${at}：發音有韓文字母以外的字`);
      if (!entry.zh || [...entry.zh].length > MAX_MEANING_LENGTH) problems.push(`${at}：中文意思是空的或太長`);
      for (const [field, text] of [["中文意思", entry.zh], ["例句的中文", entry.ex?.zh ?? ""]] as const) {
        const simplified = simplifiedIn(text);
        if (simplified.length > 0) problems.push(`${at}：${field}有簡體字 ${simplified.join("")}`);
        if (text.includes("·")) problems.push(`${at}：${field}有「·」`);
      }
      if (entry.hanja !== undefined && !/^[一-鿿]+$/.test(entry.hanja)) problems.push(`${at}：漢字欄有漢字以外的字`);
      if (entry.ex) {
        if (!entry.ex.src || !/^(krdict|tatoeba:\d+)$/.test(entry.ex.src)) problems.push(`${at}：例句沒有來源`);
        if (!entry.ex.zh) problems.push(`${at}：例句沒有中文`);
        if (!HANGUL_TEXT.test(entry.ex.ko)) problems.push(`${at}：例句的韓文欄有別的文字`);
        if ([...entry.ex.ko].length > MAX_EXAMPLE_LENGTH) problems.push(`${at}：例句太長`);
      }
    }
  }
  for (const id of index.retired) {
    if (seen.has(id)) problems.push(`${id}：retired 了還在詞庫裡`);
    if (!lockSet.has(id)) problems.push(`${id}：retired 的 id 不在 ids.lock`);
  }
  const retired = new Set(index.retired);
  for (const id of lock) if (!seen.has(id) && !retired.has(id)) problems.push(`${id}：在 ids.lock 裡卻不見了 拿掉的詞要標 retired`);
  return problems;
}

export function readVocabFiles(index: VocabIndex): Record<string, VocabEntry[]> {
  return Object.fromEntries(
    Object.keys(index.files)
      .filter((name) => existsSync(join(VOCAB_DIR, `${name}.json`)))
      .map((name) => [name, JSON.parse(readFileSync(join(VOCAB_DIR, `${name}.json`), "utf8")) as VocabEntry[]]),
  );
}

// ---------- 字母課與發音規則課 ----------

// 課是 AI 在開發時寫好的 JSON 不經 build 這裡檢查格式 念法另外用 verify-pron 對辭典

const SYLLABLES = /^[가-힣]+$/;
const LESSON_ID = /^(?:letters|rule|grammar)-[a-z-]{1,30}$/;
/** 文法課的韓文欄 只有韓文音節 空格與標點 */
const KO_SENTENCE = /^[가-힣 .,!?]+$/;
const MAX_SENTENCE_LENGTH = 32;
const BLANK = "___";
const KRDICT_SRC = /^krdict:\d+$/;

/** 字母與發音規則在 lessons.json 文法在 grammar.json 授權不同所以分開放 這裡合起來檢查 */
export function readLessons(): LessonContent {
  const files = [LESSONS_FILE, GRAMMAR_FILE].filter((file) => existsSync(file)).map((file) => JSON.parse(readFileSync(file, "utf8")) as LessonContent);
  return { lessons: files.flatMap((file) => file.lessons), retired: files.flatMap((file) => file.retired) };
}

export function readLessonLock(): string[] {
  if (!existsSync(LESSON_LOCK_FILE)) return [];
  return readFileSync(LESSON_LOCK_FILE, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

/** 文法課 例句真的含這一課的形式 題目的答案在選項裡 排序的詞塊拼得回答案 */
function checkGrammar(lesson: Lesson, at: string): string[] {
  const problems: string[] = [];
  const forms = lesson.forms ?? [];
  if (forms.length === 0) problems.push(`${at}：沒有寫這一課的文法形式 forms`);
  const sentences = lesson.sentences ?? [];
  if (sentences.length < 3 || sentences.length > 6) problems.push(`${at}：例句要 3 到 6 句`);
  for (const sentence of sentences) {
    const where = `${at}：例句「${sentence.ko}」`;
    if (!KO_SENTENCE.test(sentence.ko)) problems.push(`${where}有韓文與標點以外的字`);
    if ([...sentence.ko].length > MAX_SENTENCE_LENGTH) problems.push(`${where}太長`);
    if (!sentence.zh) problems.push(`${where}沒有中文`);
    if (sentence.mark.length === 0) problems.push(`${where}沒有標出文法形式`);
    for (const mark of sentence.mark) {
      if (!sentence.ko.includes(mark)) problems.push(`${where}標的「${mark}」不在句子裡`);
      if (!forms.some((form) => mark.includes(form))) problems.push(`${where}標的「${mark}」不是這一課的形式`);
    }
    if (/^tatoeba:\d+$/.test(sentence.src) ? !sentence.by : sentence.src !== "ai" || sentence.by !== undefined) problems.push(`${where}的來源要是 tatoeba:<句子 id> 加作者 或 ai`);
  }
  if (lesson.quiz.kind !== "grammar") return problems;
  const items = lesson.quiz.items;
  if (items.length < 5 || items.length > 8) problems.push(`${at}：練習要 5 到 8 題`);
  items.forEach((item, i) => {
    const where = `${at}：第 ${i + 1} 題`;
    if (!item.explain) problems.push(`${where}沒有解說`);
    if (item.type === "order") {
      if (item.chunks.length < 3) problems.push(`${where}排序的詞塊少於 3 個`);
      if (!item.chunks.every((chunk) => KO_SENTENCE.test(chunk) && !chunk.includes(" "))) problems.push(`${where}排序的詞塊要是不含空格的韓文`);
      if (item.chunks.join(" ") !== item.answer) problems.push(`${where}排序的詞塊拼不回答案`);
      if (new Set(item.chunks).size !== item.chunks.length) problems.push(`${where}排序的詞塊重複`);
      for (const other of item.accept ?? []) {
        if (other === item.answer || [...other.split(" ")].sort().join() !== [...item.chunks].sort().join()) problems.push(`${where}也算對的「${other}」不是詞塊的另一種排法`);
      }
      if (!item.zh) problems.push(`${where}沒有中文`);
      return;
    }
    if (item.options.length !== 4 || new Set(item.options).size !== 4) problems.push(`${where}的選項要是四個不同的`);
    if (!item.options.includes(item.answer)) problems.push(`${where}的答案不在選項裡`);
    if (!item.options.every((option) => KO_SENTENCE.test(option))) problems.push(`${where}的選項有韓文與標點以外的字`);
    if (item.type === "choice") {
      if (!item.prompt) problems.push(`${where}沒有題目`);
      return;
    }
    if (item.ko.split(BLANK).length !== 2) problems.push(`${where}的句子要剛好一個空格 ${BLANK}`);
    const filled = item.ko.replace(BLANK, item.answer);
    if (!KO_SENTENCE.test(filled) || [...filled].length > MAX_SENTENCE_LENGTH) problems.push(`${where}填好的句子有別的字或太長`);
    if (!item.zh) problems.push(`${where}沒有中文`);
  });
  return problems;
}

/** Tatoeba 的例句與跟讀的句子 句子與作者要跟原始檔一樣 */
export function verifyTatoeba(tatoebaDir: string, content: LessonContent, shadowing: ShadowContent = { sets: [], retired: [] }): string[] {
  const rows = new Map(
    readFileSync(join(tatoebaDir, "kor_sentences_detailed.tsv"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t"))
      .map(([id, , ko, by]) => [id, { ko, by }] as const),
  );
  const groups = [...content.lessons.map((lesson) => ({ id: lesson.id, sentences: lesson.sentences ?? [] })), ...shadowing.sets.map((set) => ({ id: `shadow ${set.id}`, sentences: set.sentences }))];
  return groups.flatMap((group) =>
    group.sentences
      .filter((sentence) => sentence.src.startsWith("tatoeba:"))
      .flatMap((sentence) => {
        const row = rows.get(sentence.src.slice("tatoeba:".length));
        if (!row) return [`${group.id} ${sentence.src}：Tatoeba 裡沒有這一句`];
        if (row.ko !== sentence.ko || row.by !== sentence.by) return [`${group.id} ${sentence.src}：句子或作者跟 Tatoeba 不一樣（${row.ko} ${row.by}）`];
        return [];
      }),
  );
}

// 念法要是音標形式 照韓文的讀法念出來就是它自己 不然選項會跟答案或彼此念起來一樣
// 純 node 載入不了 lib/hangul.ts 引的 JSON 拆字照 Unicode 的公式在這裡另外算
const INITIAL_JAMO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const FINAL_JAMO = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const REPRESENTATIVE = new Set(["", "ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅇ"]);
const OBSTRUENT = new Set(["ㄱ", "ㄷ", "ㅂ"]);
const LENIS = new Set(["ㄱ", "ㄷ", "ㅂ", "ㅅ", "ㅈ"]);
/** 中聲的編號 ㅔ ㅖ ㅚ ㅞ 現在念得跟 ㅐ ㅒ ㅙ 一樣 */
const MERGED_MEDIAL: Record<number, number> = { 5: 1, 7: 3, 11: 10, 15: 10 };

function splitSyllable(char: string): { initial: string; medial: number; final: string } | null {
  const code = char.codePointAt(0) ?? 0;
  if (code < 0xac00 || code > 0xd7a3) return null;
  const offset = code - 0xac00;
  return { initial: INITIAL_JAMO[Math.floor(offset / 588)], medial: Math.floor(offset / 28) % 21, final: FINAL_JAMO[offset % 28] };
}

/** 不是音標形式的原因 空的就是 收音只有 7 個代表音 也沒有一念就會變的連接 */
export function phoneticProblems(text: string): string[] {
  const syllables = [...text].map(splitSyllable);
  if (syllables.some((syllable) => syllable === null)) return ["有韓文音節以外的字"];
  const problems: string[] = [];
  syllables.forEach((syllable, i) => {
    const { final } = syllable!;
    if (!REPRESENTATIVE.has(final)) problems.push(`收音 ${final} 不是代表音`);
    const next = syllables[i + 1]?.initial;
    if (!next || !final) return;
    if (final !== "ㅇ" && next === "ㅇ") problems.push(`收音 ${final} 後面接 ㅇ 會連音`);
    if (OBSTRUENT.has(final) && LENIS.has(next)) problems.push(`收音 ${final} 後面的 ${next} 會變成硬音`);
    if (OBSTRUENT.has(final) && (next === "ㄴ" || next === "ㅁ")) problems.push(`收音 ${final} 遇到 ${next} 會鼻音化`);
    if (OBSTRUENT.has(final) && next === "ㅎ") problems.push(`收音 ${final} 遇到 ㅎ 會變成激音`);
    if ((final === "ㄴ" && next === "ㄹ") || (final === "ㄹ" && next === "ㄴ")) problems.push(`${final} 和 ${next} 會流音化`);
    if (final !== "ㄴ" && final !== "ㄹ" && next === "ㄹ") problems.push(`收音 ${final} 後面的 ㄹ 會念成 ㄴ`);
  });
  return problems;
}

const PRON_TEXT = /^[가-힣]+(?: [가-힣]+)*$/;

/**
 * 跟讀句子的念法 每個詞照 phoneticProblems 檢查 詞之間只有一個空格
 * 連著念的兩個詞之間照樣會變硬音 鼻音化 變成激音 連音要看有沒有停頓 不檢查
 */
export function pronProblems(pron: string): string[] {
  if (!PRON_TEXT.test(pron)) return ["只能有韓文音節 詞之間一個空格"];
  const words = pron.split(" ");
  const problems = words.flatMap((word) => phoneticProblems(word).map((problem) => `${word} ${problem}`));
  words.slice(1).forEach((word, i) => {
    const { final } = splitSyllable([...words[i]].at(-1)!)!;
    const { initial: next } = splitSyllable(word[0])!;
    const pair = `${words[i]} ${word}`;
    if (OBSTRUENT.has(final) && LENIS.has(next)) problems.push(`${pair}：收音 ${final} 後面的 ${next} 會變成硬音`);
    if (OBSTRUENT.has(final) && (next === "ㄴ" || next === "ㅁ")) problems.push(`${pair}：收音 ${final} 遇到 ${next} 會鼻音化`);
    if (OBSTRUENT.has(final) && next === "ㅎ") problems.push(`${pair}：收音 ${final} 遇到 ㅎ 會變成激音`);
  });
  return problems;
}

/** 比選項有沒有重複用的 念起來一樣的母音當成同一個 */
export function soundKey(text: string): string {
  return [...text]
    .map((char) => {
      const syllable = splitSyllable(char);
      return syllable ? `${syllable.initial}${MERGED_MEDIAL[syllable.medial] ?? syllable.medial}${syllable.final}|` : char;
    })
    .join("");
}

function grammarTexts(item: GrammarItem): string[] {
  if (item.type === "choice") return [item.prompt, item.explain];
  return [item.zh, item.explain];
}

/** 中文欄 說明 題目的解說與表格的標題 */
function chineseTexts(lesson: Lesson): string[] {
  const quiz = lesson.quiz.kind === "listen" ? [lesson.quiz.tip] : lesson.quiz.kind === "pron" ? lesson.quiz.items.flatMap((item) => [item.zh, item.explain]) : lesson.quiz.items.flatMap(grammarTexts);
  const table = lesson.table ? [...(lesson.table.columns ?? []), ...lesson.table.rows.flatMap((row) => [row.label ?? "", ...row.cells.flatMap((cell) => [cell?.note ?? "", lesson.table?.conj ? (cell?.text ?? "") : ""])])] : [];
  const sentences = (lesson.sentences ?? []).map((sentence) => sentence.zh);
  const review = (lesson.review ?? []).flatMap((round) => [round.scope, round.resolution]);
  return [lesson.title, lesson.heading, ...lesson.body, lesson.demo?.note ?? "", ...(lesson.examples ?? []).map((example) => example.zh), ...sentences, ...quiz, ...table, ...review];
}

/** 課的格式與內容 回傳問題的清單 空的就是通過 */
export function checkLessons(content: LessonContent, lock: string[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const lockSet = new Set(lock);
  if (lockSet.size !== lock.length) problems.push("lessons.lock 有重複的 id");
  for (const lesson of content.lessons) {
    const at = `${lesson.id}`;
    const item = `lesson:${lesson.id}`;
    if (!LESSON_ID.test(lesson.id)) problems.push(`${at}：id 格式不對`);
    if (seen.has(item)) problems.push(`${at}：id 重複`);
    seen.add(item);
    if (!lockSet.has(item)) problems.push(`${at}：沒有寫進 lessons.lock`);
    // id 的開頭決定是哪一段 字母 1 發音規則 2 文法 1 級的兩段 3 4 2 級的 5 6 3 級的 7 8 4 級的 9 10 5 級 11 6 級 12
    const expected = lesson.id.startsWith("letters-") ? [1] : lesson.id.startsWith("rule-") ? [2] : [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    if (!expected.includes(lesson.stage)) problems.push(`${at}：stage 跟 id 的開頭對不上`);
    if ((lesson.stage >= 3) !== (lesson.quiz.kind === "grammar")) problems.push(`${at}：文法的課才用文法的練習`);
    if (!lesson.title || !lesson.heading || lesson.body.length === 0) problems.push(`${at}：名稱、標題或說明是空的`);
    if (lesson.ko !== undefined && !/^[가-힣ㄱ-ㅎ/()\- ]+$/.test(lesson.ko)) problems.push(`${at}：韓文名稱或文法形式有別的字`);
    problems.push(...reviewProblems(lesson.review, at));
    for (const text of chineseTexts(lesson)) {
      const simplified = simplifiedIn(text);
      if (simplified.length > 0) problems.push(`${at}：有簡體字 ${simplified.join("")}（${text.slice(0, 20)}）`);
      if (text.includes("·")) problems.push(`${at}：有「·」（${text.slice(0, 20)}）`);
    }
    for (const row of lesson.table?.rows ?? []) {
      if (lesson.table?.columns && row.cells.length !== lesson.table.columns.length) problems.push(`${at}：表格的欄數跟標題對不上`);
      for (const cell of row.cells) {
        if (!cell || cell.mute) continue;
        if (!SYLLABLES.test(cell.say ?? cell.text)) problems.push(`${at}：表格的「${cell.text}」念的不是韓文音節`);
      }
    }
    if (lesson.demo && (lesson.demo.from.length !== lesson.demo.to.length || ![...lesson.demo.from, ...lesson.demo.to].every((text) => SYLLABLES.test(text)))) problems.push(`${at}：示意的字不是韓文音節或前後字數不同`);
    if (lesson.demo) for (const problem of phoneticProblems(lesson.demo.to.join(""))) problems.push(`${at}：示意的念法 ${lesson.demo.to.join("")} ${problem}`);
    for (const example of lesson.examples ?? []) {
      if (!SYLLABLES.test(example.ko) || !SYLLABLES.test(example.pron)) problems.push(`${at}：例詞 ${example.ko} 的寫法或念法有韓文音節以外的字`);
      for (const problem of phoneticProblems(example.pron)) problems.push(`${at}：例詞 ${example.ko} 的念法 [${example.pron}] ${problem}`);
      if (!KRDICT_SRC.test(example.src)) problems.push(`${at}：例詞 ${example.ko} 沒有記辭典的詞條編號`);
      if (!example.zh) problems.push(`${at}：例詞 ${example.ko} 沒有中文`);
    }
    if (lesson.quiz.kind === "grammar") problems.push(...checkGrammar(lesson, at));
    else if (lesson.quiz.kind === "listen") {
      if (lesson.quiz.count < 1 || lesson.quiz.count > 20) problems.push(`${at}：題數要在 1 到 20 題`);
      for (const group of lesson.quiz.groups) {
        if (group.length !== 4 || new Set(group).size !== 4) problems.push(`${at}：聽音選字的一組要是四個不同的字（${group.join(" ")}）`);
        if (!group.every((text) => SYLLABLES.test(text))) problems.push(`${at}：聽音選字有韓文音節以外的字（${group.join(" ")}）`);
      }
    } else {
      if (lesson.quiz.items.length === 0) problems.push(`${at}：沒有練習題`);
      for (const quiz of lesson.quiz.items) {
        if (!SYLLABLES.test(quiz.ko)) problems.push(`${at}：題目 ${quiz.ko} 有韓文音節以外的字`);
        if (quiz.options.length !== 4 || new Set(quiz.options.map(soundKey)).size !== 4) problems.push(`${at}：題目 ${quiz.ko} 的選項要是四個念起來不同的念法`);
        for (const option of quiz.options) for (const problem of phoneticProblems(option)) problems.push(`${at}：題目 ${quiz.ko} 的選項 [${option}] ${problem} 不是音標形式`);
        if (!quiz.options.includes(quiz.answer)) problems.push(`${at}：題目 ${quiz.ko} 的答案不在選項裡`);
        if (!quiz.options.every((option) => SYLLABLES.test(option))) problems.push(`${at}：題目 ${quiz.ko} 的選項有韓文音節以外的字`);
        if (!KRDICT_SRC.test(quiz.src)) problems.push(`${at}：題目 ${quiz.ko} 沒有記辭典的詞條編號`);
        if (!quiz.zh || !quiz.explain) problems.push(`${at}：題目 ${quiz.ko} 沒有中文或解說`);
      }
    }
  }
  for (const id of content.retired) {
    if (seen.has(`lesson:${id}`)) problems.push(`${id}：retired 了還在課程裡`);
    if (!lockSet.has(`lesson:${id}`)) problems.push(`${id}：retired 的 id 不在 lessons.lock`);
  }
  const retired = new Set(content.retired.map((id) => `lesson:${id}`));
  for (const item of lock) {
    if (!/^(?:lesson|shadow):/.test(item)) problems.push(`${item}：lessons.lock 只放 lesson: 與 shadow: 開頭的 id`);
    else if (item.startsWith("lesson:") && !seen.has(item) && !retired.has(item)) problems.push(`${item}：在 lessons.lock 裡卻不見了 拿掉的課要標 retired`);
  }
  return problems;
}

/** 盲審紀錄 一輪一筆 照第 1 輪起依序排 */
function reviewProblems(review: LessonReview[] | undefined, at: string): string[] {
  return (review ?? []).flatMap((round, i) => [
    ...(round.round !== i + 1 ? [`${at}：盲審紀錄要照第 1 輪起依序排`] : []),
    ...(!/^\d{4}-\d{2}-\d{2}$/.test(round.date) || !round.reviewer || !round.scope || !round.resolution ? [`${at}：第 ${round.round} 輪的盲審紀錄缺日期、模型、範圍或處理`] : []),
    ...(!Number.isInteger(round.issues) || round.issues < 0 ? [`${at}：第 ${round.round} 輪的問題數不是整數`] : []),
  ]);
}

/** 例詞與題目的念法 跟辭典的詞條一樣才算數 */
type PronClaim = { lesson: string; ko: string; pron: string; code: string };

export function pronClaims(content: LessonContent): PronClaim[] {
  return content.lessons.flatMap((lesson) => [
    ...(lesson.examples ?? []).map((example) => ({ lesson: lesson.id, ko: example.ko, pron: example.pron, code: example.src.slice("krdict:".length) })),
    ...(lesson.quiz.kind === "pron" ? lesson.quiz.items.map((item) => ({ lesson: lesson.id, ko: item.ko, pron: item.answer, code: item.src.slice("krdict:".length) })) : []),
  ]);
}

/** 辭典很大 一次讀一個檔 只留要核對的詞條 一個詞條可能有好幾種念法 */
export function verifyPronunciations(dictDir: string, content: LessonContent): string[] {
  const claims = pronClaims(content);
  const wanted = new Set(claims.map((claim) => claim.code));
  const found = new Map<string, { ko: string; prons: string[] }>();
  for (const name of readdirSync(dictDir).filter((n) => n.endsWith(".json")).sort()) {
    const data = JSON.parse(readFileSync(join(dictDir, name), "utf8")) as { LexicalResource: { Lexicon: { LexicalEntry: RawEntry[] } } };
    for (const raw of data.LexicalResource.Lexicon.LexicalEntry) {
      // 慣用語與俗語另外編號 會跟單字的編號撞到 只看單字
      if (!wanted.has(raw.val) || featMap(raw.feat).lexicalUnit !== "단어") continue;
      const prons = listOf(raw.WordForm)
        .map((w) => featMap(w.feat))
        .filter((w) => w.type === "발음" && w.pronunciation)
        .map((w) => w.pronunciation.replace(/ː/g, ""));
      found.set(raw.val, { ko: lemmaOf(raw) ?? "", prons });
    }
  }
  return claims.flatMap((claim) => {
    const entry = found.get(claim.code);
    const at = `${claim.lesson} ${claim.ko}（krdict:${claim.code}）`;
    if (!entry) return [`${at}：辭典裡沒有這個詞條`];
    if (entry.ko !== claim.ko) return [`${at}：詞條是 ${entry.ko} 不是 ${claim.ko}`];
    if (!entry.prons.includes(claim.pron)) return [`${at}：念法寫 [${claim.pron}] 辭典是 [${entry.prons.join("/") || "沒有"}]`];
    return [];
  });
}

function grammarQuestionForReview(item: GrammarItem, id: string): unknown {
  if (item.type === "choice") return { id, type: "選擇題", prompt: item.prompt, options: [...item.options].sort() };
  if (item.type === "fill") return { id, type: "填空", sentence: item.ko, meaning: item.zh, ...(item.hint ? { hint: item.hint } : {}), options: [...item.options].sort() };
  return { id, type: "排序", meaning: item.zh, chunks: [...item.chunks].sort() };
}

/** 給另一個 AI 盲審 只有題目與選項 沒有答案與解說 選項照字排 看不出哪個是寫題目的人放第一個的 */
export function quizForReview(content: LessonContent): unknown[] {
  return content.lessons.map((lesson) => ({
    lesson: lesson.id,
    title: lesson.ko ? `${lesson.ko} ${lesson.title}` : lesson.title,
    kind: lesson.quiz.kind,
    ...(lesson.quiz.kind === "listen"
      ? { task: "聽到其中一個字的錄音 從同一組的四個字裡選出聽到的字 請檢查每一組裡有沒有現代首爾話念起來分不出來的字", groups: lesson.quiz.groups }
      : lesson.quiz.kind === "pron"
        ? { task: "選出這個詞的標準念法", questions: lesson.quiz.items.map((item, i) => ({ id: `${lesson.id}#${i + 1}`, word: item.ko, meaning: item.zh, options: [...item.options].sort() })) }
        : { task: "每題作答 選擇題與填空選一個選項 排序把詞塊排成跟中文意思一樣的自然句子 另外寫出有沒有兩個以上的正確答案或不自然的地方", questions: lesson.quiz.items.map((item, i) => grammarQuestionForReview(item, `${lesson.id}#${i + 1}`)) }),
  }));
}

/** 給盲審的第二步 說明 變化表與例句 檢查說明對不對 韓文自不自然 中文翻得對不對 */
export function contentForReview(content: LessonContent): unknown[] {
  return content.lessons.map((lesson) => ({
    lesson: lesson.id,
    title: lesson.ko ? `${lesson.ko} ${lesson.title}` : lesson.title,
    body: lesson.body,
    ...(lesson.table ? { table: { columns: lesson.table.columns ?? [], rows: lesson.table.rows.map((row) => row.cells.map((cell) => cell?.text ?? "")) } } : {}),
    ...(lesson.sentences ? { sentences: lesson.sentences.map((sentence) => ({ ko: sentence.ko, zh: sentence.zh, highlighted: sentence.mark, source: sentence.src === "ai" ? "AI 撰寫" : "Tatoeba" })) } : {}),
  }));
}

// ---------- 跟讀 ----------

// 句子從盲審過的文法課例句挑 念法由 AI 照標準發音法寫 另一個 AI 盲審 不經 build

const SHADOW_SET_ID = /^set-\d{2}$/;
const SHADOW_SIZE = { min: 6, max: 8 };
/** 念法的說明跟 i 圓圈一樣 一則不超過 40 字 */
const NOTE_MAX_LENGTH = 40;

export function readShadowing(): ShadowContent {
  return existsSync(SHADOWING_FILE) ? (JSON.parse(readFileSync(SHADOWING_FILE, "utf8")) as ShadowContent) : { sets: [], retired: [] };
}

/**
 * 跟讀的格式與內容 回傳問題的清單 空的就是通過 每句的 lesson 是它練的文法課 從文法課挑的句子來源要一樣
 * 組照文法課的順序排 每一組最後教到的課不早於前一組
 */
export function checkShadowing(content: ShadowContent, lock: string[], lessons: LessonContent): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const seenKo = new Set<string>();
  const lockSet = new Set(lock);
  const grammarOrder = lessons.lessons.filter((lesson) => lesson.quiz.kind === "grammar").map((lesson) => lesson.id);
  const picked = new Map(lessons.lessons.flatMap((lesson) => (lesson.sentences ?? []).map((sentence) => [sentence.ko, sentence] as const)));
  let reached = -1;
  for (const set of content.sets) {
    const at = `跟讀 ${set.id}`;
    const item = `shadow:${set.id}`;
    if (!SHADOW_SET_ID.test(set.id)) problems.push(`${at}：id 格式不對`);
    if (seen.has(item)) problems.push(`${at}：id 重複`);
    seen.add(item);
    if (!lockSet.has(item)) problems.push(`${at}：沒有寫進 lessons.lock`);
    if (!set.title) problems.push(`${at}：名稱是空的`);
    if (set.sentences.length < SHADOW_SIZE.min || set.sentences.length > SHADOW_SIZE.max) problems.push(`${at}：一組要 ${SHADOW_SIZE.min} 到 ${SHADOW_SIZE.max} 句`);
    problems.push(...reviewProblems(set.review, at));
    for (const sentence of set.sentences) {
      const where = `${at}：「${sentence.ko}」`;
      if (!KO_SENTENCE.test(sentence.ko) || [...sentence.ko].length > MAX_SENTENCE_LENGTH) problems.push(`${where}有韓文與標點以外的字或太長`);
      if (seenKo.has(sentence.ko)) problems.push(`${where}重複了`);
      seenKo.add(sentence.ko);
      if (!sentence.zh) problems.push(`${where}沒有中文`);
      for (const pron of [sentence.pron, ...(sentence.alt === undefined ? [] : [sentence.alt])]) {
        for (const problem of pronProblems(pron)) problems.push(`${where}的念法 [${pron}] ${problem}`);
        if (sentence.ko.split(" ").length !== pron.split(" ").length) problems.push(`${where}的念法 [${pron}] 跟韓文的詞數對不上`);
      }
      if (sentence.alt !== undefined && sentence.alt === sentence.pron) problems.push(`${where}的另一種念法跟念法一樣`);
      if (sentence.note !== undefined && !sentence.note) problems.push(`${where}的說明是空的`);
      if (/^tatoeba:\d+$/.test(sentence.src) ? !sentence.by : sentence.src !== "ai" || sentence.by !== undefined) problems.push(`${where}的來源要是 tatoeba:<句子 id> 加作者 或 ai`);
      if (sentence.lesson === undefined || !grammarOrder.includes(sentence.lesson)) problems.push(`${where}沒有標練的是哪一課文法課`);
      // 中文可以為跟讀重寫 從文法課挑的句子來源與作者要一樣 Tatoeba 的原句不改
      const original = picked.get(sentence.ko);
      if (original && (original.src !== sentence.src || original.by !== sentence.by)) problems.push(`${where}跟文法課的同一句來源或作者不一樣`);
      if (sentence.note !== undefined && sentence.note.replace(/\s+/g, "").length > NOTE_MAX_LENGTH) problems.push(`${where}的說明超過 ${NOTE_MAX_LENGTH} 字`);
    }
    const latest = Math.max(-1, ...set.sentences.map((sentence) => grammarOrder.indexOf(sentence.lesson ?? "")));
    if (latest < reached) problems.push(`${at}：比前一組早 照文法課的順序排`);
    reached = Math.max(reached, latest);
    for (const text of [set.title, ...set.sentences.flatMap((sentence) => [sentence.zh, sentence.note ?? ""]), ...(set.review ?? []).flatMap((round) => [round.scope, round.resolution])]) {
      const simplified = simplifiedIn(text);
      if (simplified.length > 0) problems.push(`${at}：有簡體字 ${simplified.join("")}（${text.slice(0, 20)}）`);
      if (text.includes("·")) problems.push(`${at}：有「·」（${text.slice(0, 20)}）`);
    }
  }
  for (const id of content.retired) {
    if (seen.has(`shadow:${id}`)) problems.push(`跟讀 ${id}：retired 了還在`);
    if (!lockSet.has(`shadow:${id}`)) problems.push(`跟讀 ${id}：retired 的 id 不在 lessons.lock`);
  }
  const retired = new Set(content.retired.map((id) => `shadow:${id}`));
  for (const item of lock) if (item.startsWith("shadow:") && !seen.has(item) && !retired.has(item)) problems.push(`${item}：在 lessons.lock 裡卻不見了 拿掉的組要標 retired`);
  return problems;
}

/** 上一輪 content 檔裡的念法 key 是韓文 */
export type ReviewedPron = Map<string, { pron: string; alt?: string }>;

export function reviewedPron(previous: unknown): ReviewedPron {
  const sets = previous as { sentences: { ko: string; pron: string; alt?: string }[] }[];
  return new Map(sets.flatMap((set) => set.sentences.map((sentence) => [sentence.ko, { pron: sentence.pron, alt: sentence.alt }] as const)));
}

/**
 * 給另一個 AI 盲審 pron 只有韓文與中文 讓它自己寫念法再對 給了上一輪的念法就只放新加或改過念法的句子
 * content 是完整的分組 句子 念法 中文與來源
 */
export function shadowingForReview(content: ShadowContent, kind: "pron" | "content", previous?: ReviewedPron): unknown[] {
  const bracket = (pron: string | undefined) => (pron === undefined ? undefined : `[${pron}]`);
  if (kind === "pron") {
    const changed = (sentence: ShadowContent["sets"][number]["sentences"][number]) => {
      const before = previous?.get(sentence.ko);
      return !before || before.pron !== bracket(sentence.pron) || before.alt !== bracket(sentence.alt);
    };
    return content.sets
      .map((set) => ({
        set: set.id,
        task: "照標準發音法寫出每句連著念的念法 收音只寫 7 個代表音 寫出連音 硬音化 鼻音化這些念起來的樣子 詞之間照韓文的空格分開 兩種都標準的都寫出來",
        sentences: set.sentences.flatMap((sentence, i) => (changed(sentence) ? [{ id: `${set.id}#${i + 1}`, ko: sentence.ko, zh: sentence.zh }] : [])),
      }))
      .filter((set) => set.sentences.length > 0);
  }
  return content.sets.map((set, i) => ({
    set: set.id,
    no: i + 1,
    title: set.title,
    task: "檢查念法照標準發音法對不對 韓文自不自然 中文翻得對不對 組名跟句子對不對得上 組內由淺到深合不合理 有沒有用到後面的組才教的文法",
    sentences: set.sentences.map((sentence, j) => ({
      id: `${set.id}#${j + 1}`,
      ko: sentence.ko,
      pron: bracket(sentence.pron),
      ...(sentence.alt ? { alt: bracket(sentence.alt) } : {}),
      ...(sentence.note ? { note: sentence.note } : {}),
      zh: sentence.zh,
      source: sentence.src === "ai" ? "AI 撰寫（句子與中文）" : `Tatoeba 第 ${sentence.src.slice("tatoeba:".length)} 句 作者 ${sentence.by}（CC BY 2.0 FR，韓文照原句）中文是本站自己翻的`,
      ...(sentence.lesson ? { lesson: sentence.lesson } : {}),
    })),
  }));
}

/** 只留 id 開頭符合的課 例如 grammar- */
const onlyLessons = (content: LessonContent, prefix?: string): LessonContent => (prefix ? { ...content, lessons: content.lessons.filter((lesson) => lesson.id.startsWith(prefix)) } : content);

// ---------- 命令列 ----------

const USAGE = [
  "用法：",
  "  node --max-old-space-size=4096 src/dev/korean-content.ts extract <詞表 txt> <辭典 json 資料夾> <Tatoeba 資料夾> <工作檔> [等級 A|B|C 預設 A]",
  "  node src/dev/korean-content.ts build <工作檔> <中文檔>",
  "  node src/dev/korean-content.ts check",
  "  node --max-old-space-size=4096 src/dev/korean-content.ts verify-pron <辭典 json 資料夾>",
  "  node src/dev/korean-content.ts verify-tatoeba <Tatoeba 資料夾>",
  "  node src/dev/korean-content.ts quiz-export <輸出檔> [課 id 的開頭]",
  "  node src/dev/korean-content.ts content-export <輸出檔> [課 id 的開頭]",
  "  node src/dev/korean-content.ts shadow-export <輸出檔> <pron|content> [上一輪的 content 檔]",
  "  node src/dev/korean-content.ts topik-export <輸出檔> <quiz|content> [份數]",
  "  node src/dev/korean-content.ts writing-export <輸出檔> <quiz|content>",
].join("\n");

function main(args: string[]): number {
  const [command, ...rest] = args;
  const level = (rest[4] ?? "A") as VocabLevel;
  if (command === "extract" && (rest.length === 4 || rest.length === 5) && ["A", "B", "C"].includes(level)) {
    const work = extract(rest[0], rest[1], rest[2], level, codesOfOtherLevels(readIndex(), level));
    writeFileSync(rest[3], JSON.stringify(work, null, 1));
    const count = (status: WorkWord["status"]) => work.filter((word) => word.status === status).length;
    console.log(`詞表 ${work.length} 個：對到而且有中文 ${count("ok")}、對不到辭典 ${count("no-match")}、辭典沒有中文 ${count("no-zh")}、同形詞要人看 ${work.filter((w) => w.ambiguous).length}`);
    return 0;
  }
  if (command === "build" && rest.length === 2) {
    const work = JSON.parse(readFileSync(rest[0], "utf8")) as WorkWord[];
    const zh = JSON.parse(readFileSync(rest[1], "utf8")) as ZhResult;
    const entries = buildEntries(work, zh);
    writeLevel(work[0].list.level, entries);
    console.log(`寫好 ${entries.length} 個詞`);
    return main(["check"]);
  }
  if (command === "check") {
    const index = readIndex();
    const lessons = readLessons();
    const lock = readLessonLock();
    const problems = [...checkVocab(index, readVocabFiles(index), readLock()), ...checkLessons(lessons, lock), ...checkShadowing(readShadowing(), lock, lessons), ...checkTopik(readTopik(), readTopikLock()), ...checkWriting(readWriting(), readWritingLock())];
    for (const problem of problems) console.error(problem);
    console.log(problems.length === 0 ? "詞庫、課程、跟讀、TOPIK 題目與寫作題目檢查通過" : `${problems.length} 個問題`);
    return problems.length === 0 ? 0 : 1;
  }
  if (command === "verify-pron" && rest.length === 1) {
    const content = readLessons();
    const problems = verifyPronunciations(rest[0], content);
    for (const problem of problems) console.error(problem);
    console.log(problems.length === 0 ? `${pronClaims(content).length} 個念法都跟辭典一樣` : `${problems.length} 個問題`);
    return problems.length === 0 ? 0 : 1;
  }
  if (command === "verify-tatoeba" && rest.length === 1) {
    const content = readLessons();
    const shadowing = readShadowing();
    const problems = verifyTatoeba(rest[0], content, shadowing);
    for (const problem of problems) console.error(problem);
    const tatoeba = (sentences: { src: string }[]) => sentences.filter((sentence) => sentence.src.startsWith("tatoeba:")).length;
    const counts = `文法課 ${tatoeba(content.lessons.flatMap((lesson) => lesson.sentences ?? []))} 句、跟讀 ${tatoeba(shadowing.sets.flatMap((set) => set.sentences))} 句`;
    console.log(problems.length === 0 ? `Tatoeba 的句子與作者都跟原始檔一樣（${counts}）` : `${problems.length} 個問題`);
    return problems.length === 0 ? 0 : 1;
  }
  if ((command === "quiz-export" || command === "content-export") && (rest.length === 1 || rest.length === 2)) {
    const content = onlyLessons(readLessons(), rest[1]);
    const data = command === "quiz-export" ? quizForReview(content) : contentForReview(content);
    writeFileSync(rest[0], `${JSON.stringify(data, null, 1)}\n`);
    console.log(`寫好 ${rest[0]}（${content.lessons.length} 課）`);
    return 0;
  }
  if (command === "shadow-export" && (rest.length === 2 || rest.length === 3) && (rest[1] === "pron" || rest[1] === "content")) {
    const previous = rest[2] ? reviewedPron(JSON.parse(readFileSync(rest[2], "utf8"))) : undefined;
    const data = shadowingForReview(readShadowing(), rest[1], previous) as { sentences: unknown[] }[];
    writeFileSync(rest[0], `${JSON.stringify(data, null, 1)}\n`);
    console.log(`寫好 ${rest[0]}（${data.length} 組 ${data.reduce((sum, set) => sum + set.sentences.length, 0)} 句）`);
    return 0;
  }
  if (command === "topik-export" && (rest.length === 2 || rest.length === 3) && (rest[1] === "quiz" || rest[1] === "content") && (rest[2] === undefined || /^[1-9]$/.test(rest[2]))) {
    const kind = rest[1];
    const items = topikForReview(readTopik(), kind) as ({ set: string } & Record<string, unknown>)[];
    const parts = splitForReview(items, Number(rest[2] ?? 1));
    parts.forEach((part, i) => {
      const file = parts.length === 1 ? rest[0] : rest[0].replace(/(\.json)?$/, `-${"abcdefghi"[i]}.json`);
      writeFileSync(file, `${JSON.stringify({ task: REVIEW_TASKS[kind], count: part.length, questions: part }, null, 1)}\n`);
      console.log(`寫好 ${file}（${part.length} 題）`);
    });
    return 0;
  }
  if (command === "writing-export" && rest.length === 2 && (rest[1] === "quiz" || rest[1] === "content")) {
    const prompts = writingForReview(readWriting(), rest[1]);
    writeFileSync(rest[0], `${JSON.stringify({ prompts }, null, 1)}\n`);
    console.log(`寫好 ${rest[0]}（${prompts.length} 題）`);
    return 0;
  }
  console.error(USAGE);
  return 2;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
