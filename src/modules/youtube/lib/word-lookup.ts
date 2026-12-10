// 觀看頁的查單字 字幕的詞交給韓文學習的 /api/korean/lookup 查 模組之間不 import
// 回應的形狀照那邊的 Route Handler 寫在這裡

/** 韓文學習詞庫裡的一個詞條 inReview 是自己已經有這張複習卡 */
export type LookupEntry = {
  id: string;
  ko: string;
  pron: string;
  pos: string;
  level: string;
  zh: string;
  example: { ko: string; zh: string; source: string } | null;
  inReview: boolean;
};

export type LookupResponse = { word: string; entries: LookupEntry[] };

/** added 是剛加進去 exists 是本來就在複習裡 */
export type AddStatus = "added" | "exists";

const HANGUL = /[가-힣]/;
const EDGE_MARKS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** 字幕的一句照空白拆成詞 頭尾的標點拿掉 沒有韓文的不算 同一個詞只留一個 */
export function subtitleWords(text: string): string[] {
  const words = text
    .split(/\s+/)
    .map((word) => word.replace(EDGE_MARKS, ""))
    .filter((word) => HANGUL.test(word));
  return [...new Set(words)];
}

/** 詞庫裡沒有時 連到國立國語院的韓國語基礎辭典搜尋 */
export const krdictSearchUrl = (word: string) => `https://krdict.korean.go.kr/kor/dicSearch/search?mainSearchWord=${encodeURIComponent(word)}`;
