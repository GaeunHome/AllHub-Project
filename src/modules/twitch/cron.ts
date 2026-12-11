import "server-only";
import { expiringTask } from "@/core/cache";
import type { CronTask } from "@/core/module";
import { twitchTags } from "./service/cache-tags";
import { cleanupStreamEvents } from "./service/stream-events";
import { syncSubscriptions } from "./service/subscriptions";

export const twitchCron: Record<string, CronTask> = {
  sync: expiringTask(syncSubscriptions, twitchTags.streamers),
  cleanup: expiringTask(() => cleanupStreamEvents(), twitchTags.events),
};
