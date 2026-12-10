// 使用者 id 模組 id 與資料表 id 的格式 proxy 與瀏覽器的表單也會用 所以不 import 任何東西

/** core_users.id 小寫的 UUID */
export const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** 模組 id 小寫英文開頭 只有小寫英數與連字號 最多 32 字 */
export const MODULE_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

// 資料表的 serial 是 integer 更大的數字查詢時資料庫會丟錯 先當成找不到
export const MAX_SERIAL_ID = 2_147_483_647;
const SERIAL_ID_PATTERN = /^[1-9]\d{0,9}$/;

/** 範圍內的正整數才是資料表的 serial id 字串也不收 */
export function isSerialId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_SERIAL_ID;
}

/** 網址或欄位的字串 不是資料 id 就回 null 例如 0 負數 小數 前面補 0 */
export function parseSerialId(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!SERIAL_ID_PATTERN.test(text)) return null;
  const id = Number(text);
  return isSerialId(id) ? id : null;
}
