import { VOCAB_LOADERS } from "./content/vocab/loaders";
import { lemmaCandidates, type LemmaCandidate } from "./lemma";
import type { VocabEntry } from "./vocab";
import { isKnownCard } from "./vocab-index";

// 查單字用的詞庫 只在伺服器讀 照原形的候選依序對詞條 同形詞都列出來

const PREDICATE_POS = new Set(["動詞", "形容詞", "輔助動詞", "輔助形容詞"]);
const NOUN_POS = new Set(["名詞", "依存名詞", "代名詞", "數詞", "副詞"]);
// 一個字的名詞候選很容易撞到數詞與副詞 例如 사는 的 사 只對名詞與代名詞
const SHORT_NOUN_POS = new Set(["名詞", "依存名詞", "代名詞"]);

/** 一次最多列幾個詞條 */
export const LOOKUP_LIMIT = 8;

let headwords: Promise<Map<string, VocabEntry[]>> | undefined;

/** 第一次查時才載入全部詞庫 之後同一個執行個體共用 拿掉的詞不收 */
function loadHeadwords(): Promise<Map<string, VocabEntry[]>> {
  headwords ??= Promise.all(Object.values(VOCAB_LOADERS).map((load) => load()))
    .then((files) => {
      const byHeadword = new Map<string, VocabEntry[]>();
      for (const entry of files.flat()) {
        if (!isKnownCard(entry.id)) continue;
        byHeadword.set(entry.ko, [...(byHeadword.get(entry.ko) ?? []), entry]);
      }
      return byHeadword;
    })
    .catch((error: unknown) => {
      headwords = undefined;
      throw error;
    });
  return headwords;
}

function accepts(candidate: LemmaCandidate, entry: VocabEntry): boolean {
  if (candidate.kind === "word") return true;
  if (candidate.kind === "predicate") return PREDICATE_POS.has(entry.pos);
  return ([...candidate.form].length > 1 ? NOUN_POS : SHORT_NOUN_POS).has(entry.pos);
}

const isNounLike = (entry: VocabEntry) => SHORT_NOUN_POS.has(entry.pos);

/** 字幕裡的一個詞 照候選的順序列出詞庫裡的詞條 對不到回空的 */
export async function findInVocab(word: string): Promise<VocabEntry[]> {
  const candidates = lemmaCandidates(word);
  if (candidates.length === 0) return [];
  const byHeadword = await loadHeadwords();
  const [exact] = candidates;
  // 가게 남자 本身就是名詞 不再猜成 가다 남다 一個字的 와 해 常常是用言的 반말 照樣猜
  const nounItself = [...exact.form].length > 1 && (byHeadword.get(exact.form) ?? []).some(isNounLike);
  const found: VocabEntry[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (nounItself && candidate.kind === "predicate") continue;
    for (const entry of byHeadword.get(candidate.form) ?? []) {
      if (seen.has(entry.id) || !accepts(candidate, entry)) continue;
      seen.add(entry.id);
      found.push(entry);
    }
  }
  return found.slice(0, LOOKUP_LIMIT);
}
