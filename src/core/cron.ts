import "server-only";
import { jsonResponse } from "./api-route";
import { auditCron } from "./audit/cron";
import { alertCronFailure, alertCronProblems, alertStaleCrons } from "./cron-alerts";
import type { CronPlan } from "./cron-schedule";
import { safeEqual } from "./crypto";
import { coreEnv } from "./env";
import { errorKind, logError } from "./errors";
import { logsCron } from "./logs/cron";
import type { CronContext, CronTask, ModuleInfo } from "./module";
import { notificationsCron } from "./notifications/cron";
import { recordCronRun } from "./status";

// core 的放後面 模組不小心用了同名排程也蓋不掉
const CORE_TASKS: Record<string, CronTask> = { ...notificationsCron, ...auditCron, ...logsCron };

/** core 自己的排程 系統狀態頁跟模組的排程一起列出 hours 是每小時那一支在哪幾個 UTC 小時跑它 */
const CORE_PLANS: Record<string, CronPlan> = {
  "notifications:cleanup": { label: "清理舊通知、公告與邀請", hours: [21] },
  "audit:cleanup": { label: "清理操作紀錄", hours: [20] },
  "logs:cleanup": { label: "清理錯誤與警告紀錄", hours: [20] },
};

export const coreCronLabels: Record<string, string> = Object.fromEntries(Object.entries(CORE_PLANS).map(([task, { label }]) => [task, label]));

/** 模組在 info.ts 寫的排程加上 core 自己的 模組清單由 src/app 傳進來 */
export function cronPlans(modules: readonly Pick<ModuleInfo, "crons">[]): Record<string, CronPlan> {
  const fromModules = modules.flatMap((module) => (module.crons ?? []).map(({ id, label, hours }) => [id, { label, hours }] as const));
  return { ...Object.fromEntries(fromModules), ...CORE_PLANS };
}

/**
 * Vercel 300 秒會砍掉整支 過了這個時間各排程不開始新的
 * 已經送出的最慢一個 HoYoLAB 帳號約 60 秒 再留 20 秒給資料庫逾時與寫結果
 */
const INVOCATION_BUDGET_MS = 220_000;

const invocationContext = (): CronContext => ({ deadline: Date.now() + INVOCATION_BUDGET_MS });

type Modules = readonly Pick<ModuleInfo, "crons">[];
type Run = { ok: boolean; summary: string; shown: string };

// 手動跑一個與每小時那一支用同一份清單
const allTasks = (moduleTasks: Record<string, CronTask>): Record<string, CronTask> => ({ ...moduleTasks, ...CORE_TASKS });

/** 叫 CRON_SECRET 是因為 Vercel Cron 會自動帶上它 */
const authorized = (request: Request) => safeEqual(request.headers.get("authorization") ?? "", `Bearer ${coreEnv().CRON_SECRET}`);

const unauthorized = () => jsonResponse({ error: "unauthorized" }, 401);

/** 每個排程各自記一列結果 丟錯也照樣記 */
async function runTask(task: string, work: CronTask, context: CronContext): Promise<Run> {
  const startedAt = new Date();
  let run: Run;
  try {
    const summary = await work(context);
    run = { ok: true, summary, shown: summary };
  } catch (error) {
    // 錯誤訊息可能夾帶憑證 回應只放摘要 log 也只記錯誤種類
    logError("cron", `${task} 失敗`, error);
    run = { ok: false, summary: `失敗：${errorKind(error)}`, shown: "失敗（詳見伺服器 log）" };
  }
  await recordCronRun({ task, startedAt, durationMs: Date.now() - startedAt.getTime(), ok: run.ok, summary: run.summary });
  return run;
}

/** 網址上的冒號前面就是模組 id core 的也照前綴分 */
const ownerOf = (task: string) => task.slice(0, task.indexOf(":"));

/** 這個 UTC 小時該跑的排程 照 info.ts 的順序 同一個模組的放同一組 */
function dueGroups(plans: Record<string, CronPlan>, tasks: Record<string, CronTask>, hour: number): string[][] {
  const groups = new Map<string, string[]>();
  for (const [task, { hours }] of Object.entries(plans)) {
    if (!hours.includes(hour) || !Object.hasOwn(tasks, task)) continue;
    groups.set(ownerOf(task), [...(groups.get(ownerOf(task)) ?? []), task]);
  }
  return [...groups.values()];
}

/**
 * core 不能依賴模組 模組的排程由 src/app 傳進來
 * 手動跑一個排程用 cron.yml 會呼叫這裡
 */
export async function runCron(request: Request, task: string, moduleTasks: Record<string, CronTask>, modules: Modules): Promise<Response> {
  if (!authorized(request)) return unauthorized();

  const cronTasks = allTasks(moduleTasks);
  // 名稱來自網址 只認自己登記的
  // constructor 這類名稱直接查會拿到 Object 原型上的函式
  if (!Object.hasOwn(cronTasks, task)) {
    return jsonResponse({ error: `未知的排程：${task}`, tasks: Object.keys(cronTasks) }, 404);
  }

  const run = await runTask(task, cronTasks[task], invocationContext());
  // 被 300 秒上限砍掉的排程連紀錄都寫不進去 只能靠其他排程跑完時發現它太久沒跑
  await alertCronProblems({ task, failure: run.ok ? null : run.summary, plans: cronPlans(modules), now: new Date() });
  return jsonResponse({ results: { [task]: run.shown } });
}

/**
 * Vercel Cron 每個 UTC 小時呼叫一次 跑 info.ts 排在這個小時的排程
 * 同一個模組照順序一個接一個 不同模組同時跑 一個丟錯不影響其他的
 */
export async function runDueCrons(request: Request, moduleTasks: Record<string, CronTask>, modules: Modules, now?: Date): Promise<Response> {
  if (!authorized(request)) return unauthorized();

  // 讀過 header 才取時間 建置時才不會被當成可以預先算好的回應
  const at = now ?? new Date();
  const context = invocationContext();
  const cronTasks = allTasks(moduleTasks);
  const plans = cronPlans(modules);
  const results: Record<string, string> = {};
  const runGroup = async (group: string[]) => {
    for (const task of group) {
      const run = await runTask(task, cronTasks[task], context);
      results[task] = run.shown;
      if (!run.ok) await alertCronFailure({ task, failure: run.summary, plans, now: new Date() });
    }
  };
  const groups = dueGroups(plans, cronTasks, at.getUTCHours());
  await Promise.all([alertStaleCrons({ plans, now: at }), ...groups.map(runGroup)]);
  return jsonResponse({ results: Object.fromEntries(groups.flat().map((task) => [task, results[task]])) });
}
