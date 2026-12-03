// 由 src/dev/korean-content.ts 產生 不要手改
// 每個檔是一個獨立的 chunk 寫成字面的路徑打包工具才找得到

import type { VocabEntry } from "../../vocab";

/** JSON 的型別推不出詞性與等級的字面值 這裡統一當成詞庫的型別 內容由 check 檢查 */
const entries = (chunk: Promise<{ default: unknown }>) => chunk.then((loaded) => loaded.default as VocabEntry[]);

export const VOCAB_LOADERS: Record<string, () => Promise<VocabEntry[]>> = {
  "a-001": () => entries(import("./a-001.json")),
  "a-002": () => entries(import("./a-002.json")),
  "a-003": () => entries(import("./a-003.json")),
  "a-004": () => entries(import("./a-004.json")),
  "a-005": () => entries(import("./a-005.json")),
};
