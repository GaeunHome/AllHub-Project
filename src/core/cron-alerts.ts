import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { claimKey, sendOnce } from "./claim";
import { overdueNote, type CronPlan } from "./cron-schedule";
import { db } from "./db";
import { coreUsers } from "./db/schema";
import { logError } from "./errors";
import { SYSTEM_NOTIFICATIONS } from "./notifications/system";
import { notify } from "./notify";
import { listCronStatus } from "./status";
import { taipeiDateKey } from "./time";

// 排程出問題時通知站長 同一個排程一天最多一則
// 認領的 key 是排程與台北日期 太久沒跑一直沒好時隔天會再提醒

const SCOPE = "system:cron";
const RELEASE_LOG = { module: "system", what: "放掉排程通知的認領失敗" };

type CronAlert = { task: string; kind: "cron-failed" | "cron-stale"; title: string; body: string };

type CheckInput = {
  /** 剛跑完的排程 */
  task: string;
  /** 剛跑完的排程丟錯時的摘要 只有錯誤種類 */
  failure: string | null;
  plans: Readonly<Record<string, CronPlan>>;
  now: Date;
};

type Plans = CheckInput["plans"];

const labelOf = (plans: Plans, task: string) => (Object.hasOwn(plans, task) ? plans[task].label : task);

const failureAlerts = ({ task, failure, plans }: CheckInput): CronAlert[] =>
  failure === null ? [] : [{ task, kind: "cron-failed", title: `${labelOf(plans, task)} 排程失敗`, body: `${failure}，詳情在伺服器 log` }];

/** 剛跑完的排程自己不算 它的紀錄寫不進去時看起來也會像很久沒跑 */
async function overdueAlerts(plans: Plans, now: Date, justRan: string | null): Promise<CronAlert[]> {
  const rows = await listCronStatus();
  return rows.flatMap((row) => {
    if (row.task === justRan || !Object.hasOwn(plans, row.task)) return [];
    const note = overdueNote(row.lastRunAt, plans[row.task].hours, now);
    return note ? [{ task: row.task, kind: "cron-stale" as const, title: `${plans[row.task].label} 太久沒跑了`, body: note }] : [];
  });
}

/** 停用的站長是凍結 不寄 notify 也會再濾一次 */
async function activeOwners(): Promise<string[]> {
  const rows = await db()
    .select({ id: coreUsers.id })
    .from(coreUsers)
    .where(and(eq(coreUsers.role, "owner"), isNull(coreUsers.disabledAt)));
  return rows.map((row) => row.id);
}

/**
 * 同時寄好幾則時靠認領擋重複 同一個排程同一天只有一則認領得到
 * 不新增排程條數 Hobby 有上限 檢查出錯只記 log 不影響排程
 */
async function sendAlerts(collect: () => Promise<CronAlert[]>, now: Date): Promise<void> {
  try {
    const alerts = await collect();
    if (alerts.length === 0) return;
    const recipients = await activeOwners();
    if (recipients.length === 0) return;
    for (const alert of alerts) {
      try {
        await sendOnce({ scope: SCOPE, key: claimKey(alert.task, taipeiDateKey(now)), now, log: RELEASE_LOG }, () =>
          notify({ recipients, module: SYSTEM_NOTIFICATIONS.id, kind: alert.kind, title: alert.title, body: alert.body, url: SYSTEM_NOTIFICATIONS.href }),
        );
      } catch (error) {
        logError("cron", `寄不出 ${alert.task} 的通知`, error);
      }
    }
  } catch (error) {
    logError("cron", "檢查排程狀態失敗", error);
  }
}

/** 手動跑一個排程時 runCron 跑完呼叫 自己丟錯就寄失敗 順便看其他排程有沒有太久沒跑 */
export function alertCronProblems(input: CheckInput): Promise<void> {
  return sendAlerts(async () => [...failureAlerts(input), ...(await overdueAlerts(input.plans, input.now, input.task))], input.now);
}

/** 每小時那一支的排程跑完只寄自己的失敗 太久沒跑在開始時一起檢查過了 */
export function alertCronFailure(input: CheckInput & { failure: string }): Promise<void> {
  return sendAlerts(async () => failureAlerts(input), input.now);
}

/** 每小時那一支開始時跟排程同時檢查 排程被 300 秒上限砍掉也照樣檢查得到 */
export function alertStaleCrons({ plans, now }: Pick<CheckInput, "plans" | "now">): Promise<void> {
  return sendAlerts(() => overdueAlerts(plans, now, null), now);
}
