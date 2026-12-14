import "server-only";
import type { CronTask } from "@/core/module";
import { twitchCron } from "./twitch/cron";
import { starrailCron } from "./starrail/cron";
import { youtubeCron } from "./youtube/cron";
import { savingsCron } from "./savings/cron";
import { weatherCron } from "./weather/cron";
import { remindersCron } from "./reminders/cron";
import { travelCron } from "./travel/cron";
import { zzzCron } from "./zzz/cron";

/** 各模組的排程 key 會加上模組 id 前綴 例如 starrail:checkin */
const registry: Record<string, Record<string, CronTask>> = {
  twitch: twitchCron,
  starrail: starrailCron,
  youtube: youtubeCron,
  savings: savingsCron,
  weather: weatherCron,
  reminders: remindersCron,
  travel: travelCron,
  zzz: zzzCron,
};

export const cronTasks: Record<string, CronTask> = Object.fromEntries(
  Object.entries(registry).flatMap(([moduleId, tasks]) =>
    Object.entries(tasks).map(([name, task]) => [`${moduleId}:${name}`, task]),
  ),
);
