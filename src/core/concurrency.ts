import type { CronContext } from "./module";

/** 排程自己的時間上限跟這次呼叫的取早的 沒帶 context 時跟以前一樣只看自己的 */
export function cronDeadline(budgetMs: number, context?: CronContext, now = Date.now()): number {
  return Math.min(now + budgetMs, context?.deadline ?? Number.POSITIVE_INFINITY);
}

/**
 * 同一組依序處理 不同組同時處理 concurrency 組 過了 deadline 就不開始新的
 * 已送出的請求各自有逾時 回傳沒輪到的
 */
export async function eachGroupBefore<T>(deadline: number, groups: readonly (readonly T[])[], concurrency: number, task: (item: T) => Promise<void>): Promise<T[]> {
  const queue = groups.map((group) => [...group]);
  const left: T[] = [];
  const worker = async () => {
    for (let group = queue.shift(); group !== undefined; group = queue.shift()) {
      for (const [index, item] of group.entries()) {
        if (Date.now() > deadline) {
          left.push(...group.slice(index), ...queue.splice(0).flat());
          return;
        }
        await task(item);
      }
    }
  };
  // 一個出錯也等每個 worker 停下來才丟出 排程結束前不能還有請求在跑
  const results = await Promise.allSettled(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
  return left;
}

/** 每一項自己一組 */
export function eachBefore<T>(deadline: number, items: readonly T[], concurrency: number, task: (item: T) => Promise<void>): Promise<T[]> {
  return eachGroupBefore(deadline, items.map((item) => [item]), concurrency, task);
}
