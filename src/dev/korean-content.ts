// 整理韓文學習的詞庫 原始檔放在 repo 外面 路徑當參數 只讀不執行
// 用純 node 執行 相對路徑寫 .ts 型別一律 import type 用法見 docs/development.md

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { VocabEntry, VocabExample, VocabIndex, VocabLevel } from "../modules/korean/lib/vocab.ts";
import { SIMPLIFIED_CHARS } from "./korean-simplified.ts";

export const CONTENT_DIR = fileURLToPath(new URL("../modules/korean/lib/content/", import.meta.url));
const VOCAB_DIR = join(CONTENT_DIR, "vocab");
const LOCK_FILE = join(CONTENT_DIR, "ids.lock");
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

// 同形詞的編號詞表照標準國語大辭典 辭典自己另編 對不出來的由人看過指定 key 是詞表的詞與詞性
// 空字串是辭典裡沒有詞表要的那個意思 不收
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

export function extract(listFile: string, dictDir: string, tatoebaDir: string, level: VocabLevel): WorkWord[] {
  const words = parseWordList(readFileSync(listFile)).filter((word) => word.level === level);
  const dictionary = readDictionary(dictDir, new Set(words.map((word) => word.ko)));
  const sentences = readTatoeba(tatoebaDir);
  const used = new Set<string>();
  const sorted = [...words].sort((a, b) => (a.homonym ?? 0) - (b.homonym ?? 0) || a.rank - b.rank);
  const results = new Map<ListWord, WorkWord>();
  for (const word of sorted) {
    const key = `${word.word}/${word.pos}`;
    const candidates = (dictionary.get(word.ko) ?? []).filter((entry) => (LIST_POS[word.pos] ?? []).includes(entry.pos) && !used.has(entry.code));
    const manual = MANUAL_MATCH[key];
    const ranked = manual !== undefined ? candidates.filter((candidate) => candidate.code === manual) : rankCandidates(word, candidates);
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
  const lines = names.map((name) => `  "${name}": () => entries(import(${JSON.stringify(`./${name}.json`)})),`);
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

// ---------- 命令列 ----------

const USAGE = [
  "用法：",
  "  node --max-old-space-size=4096 src/dev/korean-content.ts extract <詞表 txt> <辭典 json 資料夾> <Tatoeba 資料夾> <工作檔> [等級 A]",
  "  node src/dev/korean-content.ts build <工作檔> <中文檔>",
  "  node src/dev/korean-content.ts check",
].join("\n");

function main(args: string[]): number {
  const [command, ...rest] = args;
  if (command === "extract" && rest.length >= 4) {
    const work = extract(rest[0], rest[1], rest[2], (rest[4] ?? "A") as VocabLevel);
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
    const problems = checkVocab(index, readVocabFiles(index), readLock());
    for (const problem of problems) console.error(problem);
    console.log(problems.length === 0 ? "詞庫檢查通過" : `${problems.length} 個問題`);
    return problems.length === 0 ? 0 : 1;
  }
  console.error(USAGE);
  return 2;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
