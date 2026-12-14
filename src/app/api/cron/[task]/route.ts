import { runCron } from "@/core/cron";
import { modules } from "@/modules";
import { cronTasks } from "@/modules/cron";

/**
 * 手動跑一個排程 例如 cron.yml 呼叫 /api/cron/starrail:checkin 定時的都由 /api/cron/hourly 跑
 * 模組清單給 core 算每個排程多久該跑一次 跑完順便檢查其他排程太久沒跑
 */
export async function GET(request: Request, { params }: { params: Promise<{ task: string }> }) {
  return runCron(request, (await params).task, cronTasks, modules);
}
