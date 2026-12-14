import "server-only";
import { expiringTask } from "@/core/cache";
import type { CronTask } from "@/core/module";
import { autoRedeemAll } from "./service/auto-redeem";
import { checkBatteryAll } from "./service/battery";
import { zzzTags } from "./service/cache-tags";
import { checkinAll } from "./service/checkin";
import { reencryptCookies } from "./service/maintenance";

// 帳號的 tag 標著所有 HoYoLAB 的快取 只在帳號那一列真的改了時由 service 讓它失效
export const zzzCron: Record<string, CronTask> = {
  battery: expiringTask((context) => checkBatteryAll(new Date(), context)),
  // 今天簽了沒放在快取裡 簽完讓它重讀
  checkin: expiringTask(checkinAll, zzzTags.checkin),
  reencrypt: expiringTask(reencryptCookies),
  redeem: expiringTask((context) => autoRedeemAll(undefined, context), zzzTags.redeemCodes),
};
