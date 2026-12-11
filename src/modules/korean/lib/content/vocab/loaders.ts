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
  "b-001": () => entries(import("./b-001.json")),
  "b-002": () => entries(import("./b-002.json")),
  "b-003": () => entries(import("./b-003.json")),
  "b-004": () => entries(import("./b-004.json")),
  "b-005": () => entries(import("./b-005.json")),
  "b-006": () => entries(import("./b-006.json")),
  "b-007": () => entries(import("./b-007.json")),
  "b-008": () => entries(import("./b-008.json")),
  "b-009": () => entries(import("./b-009.json")),
  "b-010": () => entries(import("./b-010.json")),
  "b-011": () => entries(import("./b-011.json")),
  "c-001": () => entries(import("./c-001.json")),
  "c-002": () => entries(import("./c-002.json")),
  "c-003": () => entries(import("./c-003.json")),
  "c-004": () => entries(import("./c-004.json")),
  "c-005": () => entries(import("./c-005.json")),
  "c-006": () => entries(import("./c-006.json")),
  "c-007": () => entries(import("./c-007.json")),
  "c-008": () => entries(import("./c-008.json")),
  "c-009": () => entries(import("./c-009.json")),
  "c-010": () => entries(import("./c-010.json")),
  "c-011": () => entries(import("./c-011.json")),
  "c-012": () => entries(import("./c-012.json")),
  "c-013": () => entries(import("./c-013.json")),
  "c-014": () => entries(import("./c-014.json")),
  "c-015": () => entries(import("./c-015.json")),
};
