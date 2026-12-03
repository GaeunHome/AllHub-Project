// 詞庫的形狀 檔案在 lib/content/vocab 由 src/dev/korean-content.ts 產生 不要手改

/** 例句 src 是 krdict 或 tatoeba:<句子 id> by 是 Tatoeba 的作者帳號 */
export type VocabExample = { ko: string; zh: string; src: string; by?: string };

/** 一張單字卡 id 是 w: 加韓國語基礎辭典的詞條編號 發出去就不改也不重用 */
export type VocabEntry = {
  id: string;
  ko: string;
  pos: string;
  zh: string;
  pron: string;
  hanja?: string;
  level: VocabLevel;
  ex?: VocabExample;
};

export type VocabLevel = "A" | "B" | "C";

/** files 照學習的先後排 拿掉的 id 只留在 retired 伺服器不再收它的作答 */
export type VocabIndex = { files: Record<string, string[]>; retired: string[] };

/** 國立國語院學習用詞彙的三個等級 */
export const LEVEL_LABELS: Record<VocabLevel, string> = { A: "初級 A", B: "中級 B", C: "高級 C" };

/** 例句來源寫在 i 圓圈裡 40 字以內 */
export function exampleSource(ex: VocabExample): string {
  const tatoeba = /^tatoeba:(\d+)$/.exec(ex.src);
  if (tatoeba) return `Tatoeba 第 ${tatoeba[1]} 句${ex.by ? ` 作者 ${ex.by}` : ""} 中文轉成繁體`;
  return "例句出自韓國語基礎辭典 中文由 AI 翻譯 另一個 AI 審過";
}
