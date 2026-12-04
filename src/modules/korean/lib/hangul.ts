import table from "./content/hangul.json";

// 韓文字母與組字 用 Unicode 的韓文音節公式算 不用套件
// 音節 = 0xAC00 + (初聲 × 21 + 中聲) × 28 + 終聲 終聲 0 是沒有收音

/** 一個字母 rom 是羅馬拼音 子音另外有名稱 */
export type Jamo = { jamo: string; rom: string; name?: string };

export const HANGUL_TABLE: { consonants: Jamo[]; doubleConsonants: Jamo[]; vowels: Jamo[]; compoundVowels: Jamo[] } = table;

/** Unicode 的排列順序 跟上面的公式對應 */
export const INITIALS = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"] as const;
export const MEDIALS = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"] as const;
export const FINALS = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"] as const;

const FIRST = 0xac00;
const LAST = 0xd7a3;

export type Syllable = { initial: string; medial: string; final: string };

/** 不是字母表裡的初聲 中聲 終聲時回 null */
export function composeSyllable({ initial, medial, final }: Syllable): string | null {
  const i = INITIALS.indexOf(initial as (typeof INITIALS)[number]);
  const m = MEDIALS.indexOf(medial as (typeof MEDIALS)[number]);
  const f = FINALS.indexOf(final as (typeof FINALS)[number]);
  if (i < 0 || m < 0 || f < 0) return null;
  return String.fromCodePoint(FIRST + (i * 21 + m) * 28 + f);
}

/** 只收一個完整的韓文音節 */
export function decomposeSyllable(text: string): Syllable | null {
  const chars = [...text];
  if (chars.length !== 1) return null;
  const code = chars[0].codePointAt(0)!;
  if (code < FIRST || code > LAST) return null;
  const offset = code - FIRST;
  return { initial: INITIALS[Math.floor(offset / 588)], medial: MEDIALS[Math.floor(offset / 28) % 21], final: FINALS[offset % 28] };
}

/** 收音只有 7 種聲音 雙收音照標準發音法念其中一個 */
export const FINAL_SOUNDS = ["ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅇ"] as const;
export type FinalSound = (typeof FINAL_SOUNDS)[number];

const FINAL_SOUND_OF: Record<string, FinalSound> = {
  ㄱ: "ㄱ", ㄲ: "ㄱ", ㅋ: "ㄱ", ㄳ: "ㄱ", ㄺ: "ㄱ",
  ㄴ: "ㄴ", ㄵ: "ㄴ", ㄶ: "ㄴ",
  ㄷ: "ㄷ", ㅅ: "ㄷ", ㅆ: "ㄷ", ㅈ: "ㄷ", ㅊ: "ㄷ", ㅌ: "ㄷ", ㅎ: "ㄷ",
  ㄹ: "ㄹ", ㄼ: "ㄹ", ㄽ: "ㄹ", ㄾ: "ㄹ", ㅀ: "ㄹ",
  ㅁ: "ㅁ", ㄻ: "ㅁ",
  ㅂ: "ㅂ", ㅍ: "ㅂ", ㅄ: "ㅂ", ㄿ: "ㅂ",
  ㅇ: "ㅇ",
};

/** 後面沒有接母音時收音念成哪個聲音 沒有收音是 null */
export const finalSound = (final: string): FinalSound | null => FINAL_SOUND_OF[final] ?? null;

/** 寫成兩個子音的收音 */
export const DOUBLE_FINALS = ["ㄳ", "ㄵ", "ㄶ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅄ"] as const;

/** 一個字單獨念 後面沒有接母音時的念法 例如 닭 念 닥 */
export function isolatedReading(text: string): string | null {
  const syllable = decomposeSyllable(text);
  if (!syllable) return null;
  return composeSyllable({ ...syllable, final: syllable.final ? (finalSound(syllable.final) ?? "") : "" });
}

/** 子音念的時候配 ㅏ 母音配不發音的 ㅇ 單獨念字母時語音會念成名稱 */
export function sayJamo(jamo: string): string {
  return composeSyllable({ initial: jamo, medial: "ㅏ", final: "" }) ?? composeSyllable({ initial: "ㅇ", medial: jamo, final: "" }) ?? jamo;
}

// 國語的羅馬字表記法 開頭與收音分開 收音照 7 種聲音
const INITIAL_ROM: Record<string, string> = { ㄱ: "g", ㄲ: "kk", ㄴ: "n", ㄷ: "d", ㄸ: "tt", ㄹ: "r", ㅁ: "m", ㅂ: "b", ㅃ: "pp", ㅅ: "s", ㅆ: "ss", ㅇ: "", ㅈ: "j", ㅉ: "jj", ㅊ: "ch", ㅋ: "k", ㅌ: "t", ㅍ: "p", ㅎ: "h" };
const FINAL_ROM: Record<FinalSound, string> = { ㄱ: "k", ㄴ: "n", ㄷ: "t", ㄹ: "l", ㅁ: "m", ㅂ: "p", ㅇ: "ng" };
const MEDIAL_ROM = new Map([...table.vowels, ...table.compoundVowels].map((vowel) => [vowel.jamo, vowel.rom]));

/** 一個字單獨念時的羅馬拼音 한 是 han 닭 是 dak */
export function romanize(text: string): string | null {
  const syllable = decomposeSyllable(text);
  if (!syllable) return null;
  const sound = syllable.final ? finalSound(syllable.final) : null;
  return `${INITIAL_ROM[syllable.initial]}${MEDIAL_ROM.get(syllable.medial) ?? ""}${sound ? FINAL_ROM[sound] : ""}`;
}
