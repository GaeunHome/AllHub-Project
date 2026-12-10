// 字幕裡的詞找原形的候選 去掉助詞與常見語尾 還原縮寫與不規則變化 再拿去對詞庫的詞條
// 是猜的 不是詞法分析 對不到或多對的都有 純函式 不 import 任何東西 瀏覽器與伺服器都能用

/** word 是原本的詞 noun 是去掉助詞或 이다 的名詞 predicate 是用言的原形 以 다 結尾 */
export type LemmaKind = "word" | "noun" | "predicate";

export type LemmaCandidate = { form: string; kind: LemmaKind };

// 音節是 0xAC00 + (初聲 × 21 + 中聲) × 28 + 終聲 數字是 Unicode 的順序
const BASE = 0xac00;
const LAST = 0xd7a3;
const L = { r: 5, ieung: 11, h: 18 } as const;
const V = { a: 0, ae: 1, ya: 2, yae: 3, eo: 4, e: 5, yeo: 6, o: 8, wa: 9, wae: 10, oe: 11, u: 13, wo: 14, eu: 18, i: 20 } as const;
const T = { none: 0, n: 4, d: 7, r: 8, b: 17, s: 19, ss: 20, h: 27 } as const;

type Syllable = { l: number; v: number; t: number };

function syllableOf(char: string | undefined): Syllable | null {
  const code = (char?.codePointAt(0) ?? 0) - BASE;
  if (code < 0 || code > LAST - BASE) return null;
  return { l: Math.floor(code / 588), v: Math.floor((code % 588) / 28), t: code % 28 };
}

const charOf = ({ l, v, t }: Syllable) => String.fromCodePoint(BASE + (l * 21 + v) * 28 + t);
const lastOf = (text: string) => syllableOf(text.at(-1));
/** 換掉最後一個音節 */
const withLast = (text: string, change: Partial<Syllable>) => {
  const last = lastOf(text);
  return last ? text.slice(0, -1) + charOf({ ...last, ...change }) : text;
};
const hasFinal = (text: string) => (lastOf(text)?.t ?? 0) !== T.none;

/** 只留韓文音節 標點 數字與英文都拿掉 */
export const cleanWord = (raw: string): string => raw.normalize("NFC").replace(/[^가-힣]/g, "");

// 助詞與 이다 after 是前一個字要不要有收音 例如 이 가 은 는 을 를
type Attach = "consonant" | "vowel" | "vowelOrR" | "consonantNotR";
type NounSuffix = { text: string; after?: Attach };

const NOUN_SUFFIXES: NounSuffix[] = [
  { text: "이었어요", after: "consonant" },
  { text: "였어요", after: "vowel" },
  { text: "이에요", after: "consonant" },
  { text: "예요", after: "vowel" },
  { text: "입니다" },
  { text: "입니까" },
  { text: "인데요" },
  { text: "인데" },
  { text: "이지만", after: "consonant" },
  { text: "이라서", after: "consonant" },
  { text: "라서", after: "vowel" },
  { text: "이야", after: "consonant" },
  { text: "이고", after: "consonant" },
  { text: "이다", after: "consonant" },
  { text: "에게서" },
  { text: "한테서" },
  { text: "에서" },
  { text: "에게" },
  { text: "한테" },
  { text: "께서" },
  { text: "까지" },
  { text: "부터" },
  { text: "하고" },
  { text: "처럼" },
  { text: "보다" },
  { text: "마다" },
  { text: "밖에" },
  { text: "이랑", after: "consonant" },
  { text: "랑", after: "vowel" },
  { text: "으로", after: "consonantNotR" },
  { text: "로", after: "vowelOrR" },
  { text: "은", after: "consonant" },
  { text: "는", after: "vowel" },
  { text: "이", after: "consonant" },
  { text: "가", after: "vowel" },
  { text: "을", after: "consonant" },
  { text: "를", after: "vowel" },
  { text: "과", after: "consonant" },
  { text: "와", after: "vowel" },
  { text: "야", after: "vowel" },
  { text: "에" },
  { text: "께" },
  { text: "도" },
  { text: "의" },
  { text: "만" },
  { text: "요" },
];

// 也是用言語尾的 拿掉後當名詞的排在用言後面 해요 先是 하다 再是 해
const WEAK_PARTICLES = new Set(["요", "도", "야"]);

function attaches(stem: string, after: Attach | undefined): boolean {
  const last = lastOf(stem);
  if (!last) return false;
  if (after === "consonant") return last.t !== T.none;
  if (after === "vowel") return last.t === T.none;
  if (after === "vowelOrR") return last.t === T.none || last.t === T.r;
  if (after === "consonantNotR") return last.t !== T.none && last.t !== T.r;
  return true;
}

/** 最多拆兩個助詞 학교에서는 → 학교에서 → 학교 */
function nounStems(word: string): { form: string; weak: boolean }[] {
  const stems: { form: string; weak: boolean }[] = [];
  const strip = (text: string, outer: string | null, depth: number) => {
    for (const suffix of NOUN_SUFFIXES) {
      if (!text.endsWith(suffix.text) || text.length <= suffix.text.length) continue;
      const stem = text.slice(0, -suffix.text.length);
      if (!attaches(stem, suffix.after)) continue;
      const first = outer ?? suffix.text;
      stems.push({ form: stem, weak: WEAK_PARTICLES.has(first) });
      if (depth < 2) strip(stem, first, depth + 1);
    }
  };
  strip(word, null, 1);
  return stems;
}

/** 아/어 形 例如 먹어 가 봐 해 더워 몰라 還原成語幹 縮寫與不規則都列出來 */
function stemsOfAo(form: string): string[] {
  const last = lastOf(form);
  if (!last || last.t !== T.none) return [];
  const head = form.slice(0, -1);
  const headLast = lastOf(head);
  const { l, v } = last;
  const stems: string[] = [];
  // 먹어 좋아 單獨一個 아 어
  if (l === L.ieung && (v === V.a || v === V.eo) && headLast) {
    stems.push(head);
    // ㄷ 不規則 들어 → 듣 ㅅ 不規則 나아 → 낫
    if (headLast.t === T.r) stems.push(withLast(head, { t: T.d }));
    if (headLast.t === T.none) stems.push(withLast(head, { t: T.s }));
    return stems;
  }
  // ㅂ 不規則 더워 → 덥 도와 → 돕
  const bieup = l === L.ieung && headLast?.t === T.none ? [withLast(head, { t: T.b })] : [];
  switch (v) {
    case V.wa:
      return [withLast(form, { v: V.o }), ...bieup];
    case V.wo:
      return [withLast(form, { v: V.u }), ...bieup];
    case V.wae:
      return [withLast(form, { v: V.oe })];
    case V.yeo:
      // 마셔 → 마시 하여 → 하
      return [withLast(form, { v: V.i }), form, ...(l === L.ieung && head.endsWith("하") ? [head] : [])];
    case V.ae:
      // 해 → 하 ㅎ 不規則 그래 → 그렇 빨개 → 빨갛
      return [...(l === L.h ? [withLast(form, { v: V.a })] : []), form, withLast(form, { v: V.eo, t: T.h }), withLast(form, { v: V.a, t: T.h })];
    case V.yae:
      return [withLast(form, { v: V.ya, t: T.h })];
    case V.e:
      return [form];
    case V.a:
    case V.eo:
      // 가 서 是縮寫 써 바빠 是 ㅡ 脫落 몰라 불러 是 르 不規則
      stems.push(form, withLast(form, { v: V.eu }));
      if (l === L.r && headLast?.t === T.r) stems.push(withLast(head, { t: T.none }) + "르");
      return stems;
    default:
      return [];
  }
}

// 接在語幹後面的語尾 vowel 是 으 開頭的 dropsR 是會讓 ㄹ 脫落的 h 是會讓 ㅎ 脫落的
type Ending = { text: string; vowel?: boolean; dropsR?: boolean; h?: boolean };

const STEM_ENDINGS: Ending[] = [
  { text: "습니다" },
  { text: "습니까" },
  { text: "는데요", dropsR: true },
  { text: "는데", dropsR: true },
  { text: "은데요", vowel: true },
  { text: "은데", vowel: true },
  { text: "네요", dropsR: true, h: true },
  { text: "네", dropsR: true, h: true },
  { text: "잖아요" },
  { text: "잖아" },
  { text: "군요" },
  { text: "구나" },
  { text: "고요" },
  { text: "고" },
  { text: "지만" },
  { text: "지요" },
  { text: "죠" },
  { text: "지" },
  { text: "으면", vowel: true },
  { text: "면", h: true },
  { text: "으세요", vowel: true },
  { text: "세요", dropsR: true },
  { text: "으십시오", vowel: true },
  { text: "십시오", dropsR: true },
  { text: "으니까", vowel: true },
  { text: "니까", dropsR: true, h: true },
  { text: "으려고", vowel: true },
  { text: "려고" },
  { text: "으러", vowel: true },
  { text: "러" },
  { text: "을까요", vowel: true },
  { text: "을게요", vowel: true },
  { text: "읍시다", vowel: true },
  { text: "는다" },
  { text: "다" },
  { text: "자" },
  { text: "기" },
  { text: "게" },
  { text: "던" },
  { text: "는", dropsR: true },
  { text: "은", vowel: true },
  { text: "을", vowel: true },
];

/** 接在 아/어 形後面的 먹어요 먹어서 먹어도 먹어야 먹어라 */
const AO_ENDINGS = ["요", "서", "서요", "도", "도요", "야", "야지", "야죠", "라"];

// 語尾的子音當成前一個字的收音 갑니다 간다 큰 갈까요
const FUSED: { t: number; after: string[] }[] = [
  { t: T.b, after: ["니다", "니까", "시다"] },
  { t: T.n, after: ["다", "데요", "데", "가요", "지", ""] },
  { t: T.r, after: ["까요", "까", "게요", "게", "래요", "래", ""] },
];

/** ㄹ 脫落 사는 → 살 */
const withR = (stem: string) => (stem && !hasFinal(stem) ? [withLast(stem, { t: T.r })] : []);
/** ㅂ 不規則接 으 開頭的語尾 추우 → 춥 */
const bieupOf = (stem: string) => {
  const last = lastOf(stem);
  const head = stem.slice(0, -1);
  return last && last.l === L.ieung && last.v === V.u && last.t === T.none && head && !hasFinal(head) ? [withLast(head, { t: T.b })] : [];
};
/** ㅎ 不規則 그러면 → 그렇 빨간 → 빨갛 */
const hieutOf = (stem: string) => {
  const last = lastOf(stem);
  return last && last.t === T.none && (last.v === V.a || last.v === V.eo || last.v === V.ya) ? [withLast(stem, { t: T.h })] : [];
};

function endingStems(word: string): string[] {
  const stems: string[] = [];
  for (const ending of STEM_ENDINGS) {
    if (!word.endsWith(ending.text) || word.length <= ending.text.length) continue;
    const stem = word.slice(0, -ending.text.length);
    stems.push(stem);
    if (ending.vowel) {
      // ㄷ 不規則 들으면 → 듣 ㅅ 不規則 나으면 → 낫
      const last = lastOf(stem);
      if (last?.t === T.r) stems.push(withLast(stem, { t: T.d }));
      if (last?.t === T.none) stems.push(withLast(stem, { t: T.s }));
    }
    if (ending.dropsR) stems.push(...withR(stem));
    if (ending.h) stems.push(...hieutOf(stem));
    stems.push(...bieupOf(stem));
  }
  for (const ending of AO_ENDINGS) {
    if (word.endsWith(ending) && word.length > ending.length) stems.push(...stemsOfAo(word.slice(0, -ending.length)));
  }
  // 반말 本身就是 아/어 形
  stems.push(...stemsOfAo(word));
  for (const { t, after } of FUSED) {
    for (const tail of after) {
      const rest = tail ? word.slice(0, -tail.length) : word;
      if ((tail && !word.endsWith(tail)) || lastOf(rest)?.t !== t) continue;
      const stem = withLast(rest, { t: T.none });
      stems.push(stem, ...withR(stem), ...bieupOf(stem), ...hieutOf(stem));
    }
  }
  return stems;
}

/** 語幹裡還有過去式 겠 與敬語 시 먹었 → 먹 가셨 → 가 */
function expandStem(stem: string, out: Set<string>, depth = 0): void {
  if (!stem || out.has(stem) || depth > 4) return;
  out.add(stem);
  if (stem.endsWith("겠") && stem.length > 1) expandStem(stem.slice(0, -1), out, depth + 1);
  if (lastOf(stem)?.t === T.ss) for (const ao of stemsOfAo(withLast(stem, { t: T.none }))) expandStem(ao, out, depth + 1);
  if (stem.endsWith("으시") && stem.length > 2) expandStem(stem.slice(0, -2), out, depth + 1);
  else if (stem.endsWith("시") && stem.length > 1) expandStem(stem.slice(0, -1), out, depth + 1);
}

/**
 * 照可能性排 原本的詞 拆掉助詞的名詞 用言的原形 하다 動詞拆出來的名詞 最後是拆掉 요 도 야 的名詞
 * 對詞庫時名詞的候選只對名詞這類 用言的候選只對動詞形容詞
 */
export function lemmaCandidates(raw: string): LemmaCandidate[] {
  const word = cleanWord(raw);
  if (!word) return [];
  const candidates: LemmaCandidate[] = [];
  const seen = new Set<string>();
  const add = (form: string, kind: LemmaKind) => {
    const key = `${kind}:${form}`;
    if (!form || seen.has(key)) return;
    seen.add(key);
    candidates.push({ form, kind });
  };

  add(word, "word");
  const nouns = nounStems(word);
  for (const noun of nouns) if (!noun.weak) add(noun.form, "noun");

  const stems = new Set<string>();
  for (const stem of endingStems(word)) expandStem(stem, stems);
  for (const stem of stems) add(`${stem}다`, "predicate");
  // 공부했어요 也可能是要查 공부
  for (const stem of stems) if (stem.endsWith("하") && stem.length > 1) add(stem.slice(0, -1), "noun");

  for (const noun of nouns) if (noun.weak) add(noun.form, "noun");
  return candidates;
}
