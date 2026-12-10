import { movedIds, swapTarget } from "@/core/order";

export type Direction = "up" | "down";

/** 已經在最前或最後 或找不到時回 null 呼叫端就不用寫資料庫 */
export function moveInOrder(ids: number[], id: number, direction: Direction): number[] | null {
  const target = swapTarget(ids, id, direction === "up" ? -1 : 1);
  return target ? movedIds(ids, id, target.beforeId) : null;
}
