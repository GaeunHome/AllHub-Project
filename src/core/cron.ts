import "server-only";
import { jsonResponse } from "./api-route";
import { auditCron } from "./audit/cron";
import { alertCronProblems } from "./cron-alerts";
import type { CronPlan } from "./cron-schedule";
import { safeEqual } from "./crypto";
import { coreEnv } from "./env";
import { errorKind, logError } from "./errors";
import type { CronTask, ModuleInfo } from "./module";
import { notificationsCron } from "./notifications/cron";
import { recordCronRun } from "./status";

// core 的放後面 模組不小心用了同名排程也蓋不掉
const CORE_TASKS: Record<string, CronTask> = { ...notificationsCron, ...auditCron };

/** core 自己的排程 系統狀態頁跟模組的排程一起列出 hours 照 vercel.json */
const CORE_PLANS: Record<string, CronPlan> = {
  "notifications:cleanup": { label: "清理舊通知、公告與邀請", hours: [21] },
  "audit:cleanup": { label: "清理操作紀錄", hours: [20] },
};

export const coreCronLabels: Record<string, string> = Object.fromEntries(Object.entries(CORE_PLANS).map(([task, { label }]) => [task, label]));

/** 模組在 info.ts 寫的排程加上 core 自己的 模組清單由 src/app 傳進來 */
export function cronPlans(modules: readonly Pick<ModuleInfo, "crons">[]): Record<string, CronPlan> {
  const fromModules = modules.flatMap((module) => (module.crons ?? []).map(({ id, label, hours }) => [id, { label, hours }] as const));
  return { ...Object.fromEntries(fromModules), ...CORE_PLANS };
}

/**
 * core 不能依賴模組 模組的排程由 src/app 傳進來
 * 叫 CRON_SECRET 是因為 Vercel Cron 會自動帶上它
 */
export async function runCron(request: Request, task: string, moduleTasks: Record<string, CronTask>, modules: readonly Pick<ModuleInfo, "crons">[] = []): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${coreEnv().CRON_SECRET}`)) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  const cronTasks: Record<string, CronTask> = { ...moduleTasks, ...CORE_TASKS };
  // 名稱來自網址 只認自己登記的
  // constructor 這類名稱直接查會拿到 Object 原型上的函式
  if (!Object.hasOwn(cronTasks, task)) {
    return jsonResponse({ error: `未知的排程：${task}`, tasks: Object.keys(cronTasks) }, 404);
  }

  const startedAt = new Date();
  let run: { ok: boolean; summary: string; shown: string };
  try {
    const summary = await cronTasks[task]();
    run = { ok: true, summary, shown: summary };
  } catch (error) {
    // 錯誤訊息可能夾帶憑證 回應只放摘要 log 也只記錯誤種類
    logError("cron", `${task} 失敗`, error);
    run = { ok: false, summary: `失敗：${errorKind(error)}`, shown: "失敗（詳見伺服器 log）" };
  }
  await recordCronRun({ task, startedAt, durationMs: Date.now() - startedAt.getTime(), ok: run.ok, summary: run.summary });
  // 被 300 秒上限砍掉的排程連紀錄都寫不進去 只能靠其他排程跑完時發現它太久沒跑
  await alertCronProblems({ task, failure: run.ok ? null : run.summary, plans: cronPlans(modules), now: new Date() });
  return jsonResponse({ results: { [task]: run.shown } });
}
