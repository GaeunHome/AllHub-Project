import { runCron } from "@/core/cron";
import { modules } from "@/modules";
import { cronTasks } from "@/modules/cron";

/**
 * 排程一律用 /api/cron/starrail:checkin 這種網址 Vercel Cron 的 path 不依賴 query 字串
 * 模組清單給 core 算每個排程多久該跑一次 跑完順便檢查其他排程太久沒跑
 */
export async function GET(request: Request, { params }: { params: Promise<{ task: string }> }) {
  return runCron(request, (await params).task, cronTasks, modules);
}
