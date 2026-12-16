import "server-only";
import type { CronTask } from "../module";
import { cleanupLogs } from "./store";

/** core 自己的排程 名稱已帶前綴 runCron 會合併進模組的排程清單 只動紀錄 不用讓快取失效 */
export const logsCron: Record<string, CronTask> = {
  "logs:cleanup": () => cleanupLogs(),
};
