import "server-only";
import { expiringTask } from "@/core/cache";
import type { CronTask } from "@/core/module";
import { reencryptCookies } from "./service/maintenance";

// 帳號的 tag 標著所有 HoYoLAB 的快取 只在帳號那一列真的改了時由 service 讓它失效
export const zzzCron: Record<string, CronTask> = {
  reencrypt: expiringTask(reencryptCookies),
};
