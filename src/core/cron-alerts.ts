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

const labelOf = (plans: CheckInput["plans"], task: string) => (Object.hasOwn(plans, task) ? plans[task].label : task);

/** 剛跑完的排程自己不算 它的紀錄寫不進去時看起來也會像很久沒跑 */
async function overdueAlerts({ task, plans, now }: CheckInput): Promise<CronAlert[]> {
  const rows = await listCronStatus();
  return rows.flatMap((row) => {
    if (row.task === task || !Object.hasOwn(plans, row.task)) return [];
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
 * runCron 每跑完一個排程呼叫一次 自己丟錯就寄失敗 順便看其他排程有沒有太久沒跑
 * 不新增排程條數 Hobby 有上限 檢查出錯只記 log 不影響排程
 */
export async function alertCronProblems(input: CheckInput): Promise<void> {
  try {
    const { task, failure, now } = input;
    const failed: CronAlert[] = failure === null ? [] : [{ task, kind: "cron-failed", title: `${labelOf(input.plans, task)} 排程失敗`, body: `${failure}，詳情在伺服器 log` }];
    const alerts = [...failed, ...(await overdueAlerts(input))];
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
