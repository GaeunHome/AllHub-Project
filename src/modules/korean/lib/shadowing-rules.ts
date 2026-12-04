// 跟讀的形狀與規則 伺服器與畫面共用 內容在 content/shadowing.json

import { daysBetweenKeys, taipeiDateKey } from "@/core/time";
import { decomposeSyllable } from "./hangul";
import type { LessonReview } from "./lesson-rules";

/**
 * pron 是照標準發音法寫的念法 不含括號 詞之間照韓文的空格分開 alt 是另一種也標準的念法 note 是念法的說明
 * src 是 tatoeba:<句子 id> 加作者 by 或 ai lesson 是它練的文法課 從文法課挑的句子中文可以重寫
 */
export type ShadowSentence = { ko: string; pron: string; alt?: string; zh: string; src: string; by?: string; lesson?: string; note?: string };

/** 一組 6 到 8 句 照文法課的順序由淺到深 review 是另一個 AI 盲審的紀錄 */
export type ShadowSet = { id: string; title: string; sentences: ShadowSentence[]; review?: LessonReview[] };

/** 組的 id 發出去就不改 拿掉的放 retired 進度留著 */
export type ShadowContent = { sets: ShadowSet[]; retired: string[] };

export const SHADOW_SET_ID_PATTERN = /^set-\d{2}$/;

/** 進度表的 item id 每組一列 */
export const shadowItemId = (id: string) => `shadow:${id}`;
export const isShadowItem = (item: string) => item.startsWith("shadow:");

/** 每句自己評 一組練完存這幾句的平均 */
export const SELF_RATINGS = [
  { score: 0, label: "再練一次" },
  { score: 50, label: "差不多" },
  { score: 100, label: "很像" },
] as const;

export type SelfScore = (typeof SELF_RATINGS)[number]["score"];

/** 一組的分數 每句的自評平均後四捨五入 */
export function shadowScore(scores: readonly number[]): number {
  return scores.length === 0 ? 0 : Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}

/** 都練過以後一天換一組 從這天算起 */
const ROTATION_START = "2026-12-07";

type ShadowProgress = { item: string; completedAt: string | null };

/**
 * 今天練哪一組 照順序第一組在今天以前還沒練完的 今天練完了也不換 一整天都是同一組
 * 每組都練過以後照日期輪流 completedAt 是第一次練完那一組的時間
 */
export function todaysShadowSet(setIds: readonly string[], progress: readonly ShadowProgress[], today: string): string | null {
  if (setIds.length === 0) return null;
  const doneBefore = new Set(progress.filter((row) => row.completedAt !== null && taipeiDateKey(new Date(row.completedAt)) < today).map((row) => row.item));
  const first = setIds.find((id) => !doneBefore.has(shadowItemId(id)));
  if (first) return first;
  const count = setIds.length;
  return setIds[((daysBetweenKeys(ROTATION_START, today) % count) + count) % count];
}

export type SpokenPart = { text: string; miss: boolean };

/** 一個字拆成初聲 中聲 收音 沒有收音就只有兩個 */
const jamoOf = (char: string): string[] => {
  const syllable = decomposeSyllable(char);
  if (!syllable) return [];
  return syllable.final ? [syllable.initial, syllable.medial, syllable.final] : [syllable.initial, syllable.medial];
};

/**
 * 語音辨識聽到的跟原句比 照韓文字母拆開對 有字母沒對上的字標出來
 * 空白 標點與韓文以外的字不算 結果只在瀏覽器裡用 不送伺服器
 */
export function compareSpoken(target: string, heard: string): { parts: SpokenPart[]; missed: string[] } {
  const chars = [...target];
  const wanted = chars.flatMap((char, index) => jamoOf(char).map((jamo) => ({ jamo, index })));
  const got = [...heard].flatMap(jamoOf);
  // 最長共同子序列 對上的字母記下來
  const table = Array.from({ length: wanted.length + 1 }, () => new Array<number>(got.length + 1).fill(0));
  for (let i = wanted.length - 1; i >= 0; i--) {
    for (let j = got.length - 1; j >= 0; j--) {
      table[i][j] = wanted[i].jamo === got[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const matched = new Set<number>();
  for (let i = 0, j = 0; i < wanted.length && j < got.length; ) {
    if (wanted[i].jamo === got[j]) {
      matched.add(i);
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  const missedIndexes = new Set(wanted.filter((_, i) => !matched.has(i)).map((item) => item.index));
  const parts: SpokenPart[] = [];
  chars.forEach((char, index) => {
    const miss = missedIndexes.has(index);
    const last = parts.at(-1);
    if (last && last.miss === miss) last.text += char;
    else parts.push({ text: char, miss });
  });
  return { parts, missed: chars.filter((_, index) => missedIndexes.has(index)) };
}
