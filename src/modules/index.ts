import type { ModuleInfo } from "@/core/module";
import { twitchInfo } from "./twitch/info";
import { starrailInfo } from "./starrail/info";
import { youtubeInfo } from "./youtube/info";
import { savingsInfo } from "./savings/info";
import { weatherInfo } from "./weather/info";
import { remindersInfo } from "./reminders/info";
import { transitInfo } from "./transit/info";
import { travelInfo } from "./travel/info";
import { koreanInfo } from "./korean/info";
import { zzzInfo } from "./zzz/info";

/** 新增模組的步驟見 docs/architecture.md 導覽列與首頁依這裡的順序顯示 */
export const modules: ModuleInfo[] = [twitchInfo, youtubeInfo, starrailInfo, zzzInfo, savingsInfo, travelInfo, transitInfo, weatherInfo, remindersInfo, koreanInfo];
