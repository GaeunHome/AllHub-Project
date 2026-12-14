import { runDueCrons } from "@/core/cron";
import { modules } from "@/modules";
import { cronTasks } from "@/modules/cron";

/**
 * Vercel Cron 每個 UTC 小時呼叫一次 Hobby 每條一天最多一次 合成一支條數才固定是 24 條
 * 該跑哪些照模組 info.ts 的 crons 手動跑一個排程照舊用 /api/cron/<排程>
 */
export async function GET(request: Request) {
  return runDueCrons(request, cronTasks, modules);
}
