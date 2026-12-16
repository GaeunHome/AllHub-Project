import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditCron } from "@/core/audit/cron";
import { logsCron } from "@/core/logs/cron";
import { coreCronLabels, cronPlans } from "@/core/cron";
import { notificationsCron } from "@/core/notifications/cron";
import { cronTasks } from "../cron";
import { modules } from "../index";

const { crons } = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };

const registered = [...Object.keys(cronTasks), ...Object.keys(notificationsCron), ...Object.keys(auditCron), ...Object.keys(logsCron)];
const plans = cronPlans(modules);
const hoursOf = (task: string) => [...plans[task].hours].sort((a, b) => a - b);
const EVERY_UTC_HOUR = Array.from({ length: 24 }, (_, hour) => hour);

// 每小時那一支只照 info.ts 的時段跑 登記了卻沒寫時段的排程永遠不會自動跑
// 只能手動跑的排程列在這裡 hours 寫空陣列
const MANUAL_ONLY: string[] = [];

describe("排程清單", () => {
  it("每個排程都有中文名稱 系統狀態頁才不會只看到代碼", () => {
    const labels = [...modules.flatMap((module) => (module.crons ?? []).map((cron) => cron.id)), ...Object.keys(coreCronLabels)].sort();

    expect(labels).toEqual([...registered].sort());
  });

  it("vercel.json 固定 24 條：都呼叫 /api/cron/hourly，每個 UTC 小時（0–23 點）整點各一條，排程再多也不會碰到 Vercel 每個專案 100 條的上限", () => {
    expect(crons).toHaveLength(24);
    expect(new Set(crons.map((c) => c.path))).toEqual(new Set(["/api/cron/hourly"]));
    expect(crons.map((c) => c.schedule).sort()).toEqual(EVERY_UTC_HOUR.map((hour) => `0 ${hour} * * *`).sort());
  });

  // 太久沒跑也照這份時段算 不然會誤報或漏報
  it("每個登記的排程（模組的與 core 的 notifications:cleanup、audit:cleanup、logs:cleanup）都在 info.ts 或 core 寫了時段：UTC 0–23 點、不重複；只能手動跑的另外列、時段是空的", () => {
    expect(MANUAL_ONLY.filter((task) => !registered.includes(task))).toEqual([]);
    expect(Object.keys(plans).sort()).toEqual([...registered].sort());
    for (const task of registered) {
      const hours = hoursOf(task);
      expect({ task, hours: hours.length > 0 }).toEqual({ task, hours: !MANUAL_ONLY.includes(task) });
      expect({ task, valid: hours.every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23) && new Set(hours).size === hours.length }).toEqual({ task, valid: true });
    }
  });

  it("理財的固定收支每天自動記帳：在 UTC 16 點那個小時（台北 0 點多，台北已經是新的一天）；資產走勢同一個小時、在 info.ts 排在它後面（同一個模組照順序跑，當天的紀錄都記好了才算市值）", () => {
    const savings = modules.find((module) => module.id === "savings")!.crons!.map((cron) => cron.id);

    expect(hoursOf("savings:recurring")).toEqual([16]);
    expect(hoursOf("savings:trend")).toEqual([16]);
    expect(savings.indexOf("savings:recurring")).toBeLessThan(savings.indexOf("savings:trend"));
  });

  it("星穹鐵道的自動兌換每天一次：只有一個時段", () => {
    expect(hoursOf("starrail:redeem")).toHaveLength(1);
  });

  it("天氣的下雨提醒每天早上一次：只在 UTC 22 點那個小時（台北 6 點多，Hobby 只保證那個小時內）", () => {
    expect(hoursOf("weather:rain")).toEqual([22]);
  });

  it("天氣警特報大約每小時檢查一次：每個 UTC 小時都跑（特報隨時會發）", () => {
    expect(hoursOf("weather:warnings")).toEqual(EVERY_UTC_HOUR);
  });

  it("提醒與倒數每天兩次：UTC 23 點與 4 點那個小時（台北 7 點多與 12 點多；早上寄不出去的中午補寄，隔天項目就刪掉了）", () => {
    expect(hoursOf("reminders:daily")).toEqual([4, 23]);
  });

  it("開拓力提醒大約每小時跑一次：每個 UTC 小時都跑（GitHub Actions 的定時排程常漏跑，不再用）", () => {
    expect(hoursOf("starrail:stamina")).toEqual(EVERY_UTC_HOUR);
  });

  it("notifications:cleanup 每天一次，排在沒有其他每天一次排程的小時（每小時的不算，每個小時都有）", () => {
    const [hour, ...rest] = hoursOf("notifications:cleanup");
    const daily = registered.filter((task) => task !== "notifications:cleanup" && plans[task].hours.length < 24);

    expect(rest).toEqual([]);
    expect(daily.filter((task) => plans[task].hours.includes(hour))).toEqual([]);
  });
});
