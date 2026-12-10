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

/** 等級是檔名的開頭 a-001 是初級 A */
const levelOfFile = (file: string) => file[0].toUpperCase() as VocabLevel;

/** 詞庫裡有的等級 照檔名的順序 */
export const VOCAB_LEVELS: readonly VocabLevel[] = [...new Set(Object.keys(VOCAB_INDEX.files).map(levelOfFile))];

/** 這一級的詞庫檔 照學習的先後 單字庫頁交給瀏覽器載入 */
export const levelFiles = (level: VocabLevel): string[] => Object.keys(VOCAB_INDEX.files).filter((file) => levelOfFile(file) === level);

/** 拿掉的卡與文法卡不在檔裡 沒有等級 */
export function levelOfCard(id: string): VocabLevel | undefined {
  const file = FILE_OF.get(id);
  return file === undefined ? undefined : levelOfFile(file);
}

/** 單字庫頁網址的 ?level= 認不得的是第一級 */
export function vocabLevelOf(value: string | string[] | undefined): VocabLevel {
  const wanted = typeof value === "string" ? value.toUpperCase() : "";
  return VOCAB_LEVELS.find((level) => level === wanted) ?? VOCAB_LEVELS[0];
}

/** 單字庫每個等級學了幾個 拿掉的卡不在檔裡所以不算 */
export function levelProgress(learned: Iterable<string>): LevelProgress[] {
  const levels = new Map<string, LevelProgress>();
  for (const [file, ids] of Object.entries(VOCAB_INDEX.files)) {
    const level = levelOfFile(file);
    const row = levels.get(level) ?? { level, learned: 0, total: 0 };
    row.total += ids.length;
    levels.set(level, row);
  }
  for (const id of new Set(learned)) {
    const level = levelOfCard(id);
    const row = level && levels.get(level);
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
