import { movedIds, sameOrder, swapTarget } from "@/core/order";
import type { TripItem } from "../service/trips";

export type Move = { itemId: number; toDay: string | null; beforeId: number | null };

const byPosition = (a: TripItem, b: TripItem) => a.position - b.position || a.id - b.id;

export const itemsOfDay = (items: readonly TripItem[], day: string | null) => items.filter((item) => item.day === day).sort(byPosition);

const idsOfDay = (items: readonly TripItem[], day: string | null) => itemsOfDay(items, day).map((item) => item.id);

/** 放開時畫面先換好 等伺服器回來 service 的 moveItem 也用 core/order 的 movedIds */
export function moveInBoard(items: readonly TripItem[], { itemId, toDay, beforeId }: Move): TripItem[] {
  if (!items.some((item) => item.id === itemId)) return [...items];
  const positions = new Map(movedIds(idsOfDay(items, toDay), itemId, beforeId).map((id, position) => [id, position]));
  return items.map((item) => {
    const position = positions.get(item.id);
    return position === undefined ? item : { ...item, day: toDay, position };
  });
}

/** 上移下移是拖曳的替代方式 鍵盤與手機都用得到 回傳放在哪一項前面 到頭了回 undefined */
export function neighbourMove(items: readonly TripItem[], itemId: number, direction: -1 | 1): Move | undefined {
  const moving = items.find((item) => item.id === itemId);
  if (!moving) return undefined;
  const target = swapTarget(idsOfDay(items, moving.day), itemId, direction);
  return target ? { itemId, toDay: moving.day, beforeId: target.beforeId } : undefined;
}

/** 放回原位時不送出 不然白白通知同行的人 service 的 moveItem 也照這樣回 false */
export function isSamePlace(items: readonly TripItem[], { itemId, toDay, beforeId }: Move): boolean {
  const moving = items.find((item) => item.id === itemId);
  if (!moving || moving.day !== toDay) return false;
  const ids = idsOfDay(items, toDay);
  return sameOrder(movedIds(ids, itemId, beforeId), ids);
}

export type CardBox = { id: number; top: number; height: number };

/** 落在一項的上半部就放它前面 比全部都低就放最後 回傳 null */
export function beforeIdAt(cards: readonly CardBox[], y: number): number | null {
  return cards.find((card) => y < card.top + card.height / 2)?.id ?? null;
}

/** 方向鍵左右 移到旁邊那一排的最後 */
export function adjacentListMove(items: readonly TripItem[], lists: readonly (string | null)[], itemId: number, direction: -1 | 1): Move | undefined {
  const moving = items.find((item) => item.id === itemId);
  if (!moving) return undefined;
  const next = lists.indexOf(moving.day) + direction;
  return next < 0 || next >= lists.length ? undefined : { itemId, toDay: lists[next], beforeId: null };
}

/** 手機第一眼看到哪一天 旅途中是今天 其他時候第 1 天 */
export function startDay(days: readonly string[], today: string): string | null {
  return days.includes(today) ? today : (days[0] ?? null);
}

/** 手機的切換列 使用者要先看到行程 想去的點放最後 */
export function dayTabs<T extends { day: string | null }>(lists: readonly T[]): T[] {
  return [...lists.filter((list) => list.day !== null), ...lists.filter((list) => list.day === null)];
}
