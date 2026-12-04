import index from "./content/vocab/index.json";
import type { VocabIndex, VocabLevel } from "./vocab";

// 詞庫的索引 只在伺服器讀 驗證卡片 id 與挑新單字用 卡片內容在瀏覽器用 import() 載入

const VOCAB_INDEX: VocabIndex = index;

/** 照學習的先後排好的 id 拿掉的不在裡面 */
export const VOCAB_ORDER: readonly string[] = Object.values(VOCAB_INDEX.files).flat();

const FILE_OF = new Map(Object.entries(VOCAB_INDEX.files).flatMap(([file, ids]) => ids.map((id) => [id, file] as const)));

export const VOCAB_TOTAL = VOCAB_ORDER.length;

/** 詞庫裡有而且沒拿掉的才收作答 */
export const isKnownCard = (id: string): boolean => FILE_OF.has(id);

export const fileOfCard = (id: string): string | undefined => FILE_OF.get(id);

export type LevelProgress = { level: VocabLevel; learned: number; total: number };

/** 單字庫每個等級學了幾個 等級是檔名的開頭 拿掉的卡不在檔裡所以不算 */
export function levelProgress(learned: Iterable<string>): LevelProgress[] {
  const levels = new Map<string, LevelProgress>();
  for (const [file, ids] of Object.entries(VOCAB_INDEX.files)) {
    const level = file[0].toUpperCase() as VocabLevel;
    const row = levels.get(level) ?? { level, learned: 0, total: 0 };
    row.total += ids.length;
    levels.set(level, row);
  }
  for (const id of new Set(learned)) {
    const file = FILE_OF.get(id);
    const row = file && levels.get(file[0].toUpperCase());
    if (row) row.learned += 1;
  }
  return [...levels.values()];
}

/** 照順序挑還沒學過的 learned 是這個人已經有列的卡 */
export function nextNewCards(learned: ReadonlySet<string>, count: number): string[] {
  const picked: string[] = [];
  for (const id of VOCAB_ORDER) {
    if (picked.length >= count) break;
    if (!learned.has(id)) picked.push(id);
  }
  return picked;
}
