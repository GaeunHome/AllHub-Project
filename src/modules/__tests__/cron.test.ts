import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditCron } from "@/core/audit/cron";
import { coreCronLabels, cronPlans } from "@/core/cron";
import { notificationsCron } from "@/core/notifications/cron";
import { cronTasks } from "../cron";
import { modules } from "../index";

const { crons } = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };

// 登記了卻沒排進 vercel.json 的排程永遠不會自動跑 反過來 Vercel 會呼叫到不存在的排程
// 只能手動跑的排程列在這裡
const MANUAL_ONLY: string[] = [];

describe("排程清單", () => {
  it("每個排程都有中文名稱 系統狀態頁才不會只看到代碼", () => {
    const labels = [...modules.flatMap((module) => (module.crons ?? []).map((cron) => cron.id)), ...Object.keys(coreCronLabels)].sort();

    expect(labels).toEqual([...Object.keys(cronTasks), ...Object.keys(notificationsCron), ...Object.keys(auditCron)].sort());
  });

  it("登記的排程（模組的與 core 的 notifications:cleanup、audit:cleanup）跟 vercel.json 的路徑一一對應；只能手動跑的另外列", () => {
    const registered = [...Object.keys(cronTasks), ...Object.keys(notificationsCron), ...Object.keys(auditCron)];
    const scheduled = [...new Set(crons.map((c) => c.path))].sort();

    expect(MANUAL_ONLY.filter((task) => !registered.includes(task))).toEqual([]);
    expect(scheduled).toEqual(
      registered
        .filter((task) => !MANUAL_ONLY.includes(task))
        .map((task) => `/api/cron/${task}`)
        .sort(),
    );
  });

  // 太久沒跑照這份時段算 不然會誤報或漏報
  it("系統狀態照 vercel.json 算多久該跑一次：模組 info.ts 與 core 的 crons 寫的 hours 等於 vercel.json 排的 UTC 小時，只能手動跑的是空的", () => {
    const registered = [...Object.keys(cronTasks), ...Object.keys(notificationsCron), ...Object.keys(auditCron)];
    const plans = cronPlans(modules);
    const scheduledHours = (task: string) =>
      crons
        .filter((c) => c.path === `/api/cron/${task}`)
        .map((c) => Number(c.schedule.split(" ")[1]))
        .sort((a, b) => a - b);

    // 時段只看小時 每週或每月的排程要另外算間隔
    expect(crons.filter((c) => !/^\d{1,2} \d{1,2} \* \* \*$/.test(c.schedule))).toEqual([]);
    expect(Object.keys(plans).sort()).toEqual([...registered].sort());
    expect(Object.fromEntries(registered.map((task) => [task, [...plans[task].hours].sort((a, b) => a - b)]))).toEqual(Object.fromEntries(registered.map((task) => [task, scheduledHours(task)])));
  });

  it("理財的固定收支每天自動記帳：vercel.json 在台北 00:30 呼叫（UTC 16:30，Hobby 只保證那個小時內，台北還是同一天）", () => {
    expect(crons).toContainEqual({ path: "/api/cron/savings:recurring", schedule: "30 16 * * *" });
  });

  it("理財的除權息通知每天開盤前一次：vercel.json 只有一條、在台北 08:00 那個小時（UTC 0 點，Hobby 只保證那個小時內，9 點開盤前寄到）", () => {
    const dividends = crons.filter((c) => c.path === "/api/cron/savings:dividends").map((c) => c.schedule);

    expect(dividends).toHaveLength(1);
    expect(dividends[0]).toMatch(/^\d{1,2} 0 \* \* \*$/);
  });

  it("星穹鐵道的自動兌換每天一次：vercel.json 只有一條、每天固定的時間", () => {
    const redeem = crons.filter((c) => c.path === "/api/cron/starrail:redeem");

    expect(redeem).toHaveLength(1);
    expect(redeem[0].schedule).toMatch(/^\d+ \d+ \* \* \*$/);
  });

  it("天氣的下雨提醒每天早上一次：vercel.json 只有一條、在台北 06:00 那個小時（UTC 22 點，Hobby 只保證那個小時內）", () => {
    const rain = crons.filter((c) => c.path === "/api/cron/weather:rain").map((c) => c.schedule);

    expect(rain).toHaveLength(1);
    expect(rain[0]).toMatch(/^\d{1,2} 22 \* \* \*$/);
  });

  it("天氣警特報大約每小時檢查一次：vercel.json 每個 UTC 小時各一條（特報隨時會發，Hobby 每條一天最多一次）", () => {
    const hours = crons
      .filter((c) => c.path === "/api/cron/weather:warnings")
      .map((c) => Number(c.schedule.match(/^\d{1,2} (\d{1,2}) \* \* \*$/)?.[1]))
      .sort((a, b) => a - b);

    expect(hours).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
  });

  it("提醒與倒數每天兩次：vercel.json 在台北 07:00 與 12:00 那個小時各一條（UTC 23 點與 4 點，Hobby 只保證那個小時內；早上寄不出去的中午補寄，隔天項目就刪掉了）", () => {
    const hours = crons
      .filter((c) => c.path === "/api/cron/reminders:daily")
      .map((c) => Number(c.schedule.match(/^\d{1,2} (\d{1,2}) \* \* \*$/)?.[1]))
      .sort((a, b) => a - b);

    expect(hours).toEqual([4, 23]);
  });

  it("排程總數在 Vercel 每個專案 100 條的上限內", () => {
    expect(crons.length).toBeLessThanOrEqual(100);
  });

  it("開拓力提醒大約每小時跑一次：vercel.json 每個 UTC 小時各一條（Hobby 每條一天最多一次；GitHub Actions 的定時排程常漏跑，不再用）", () => {
    const stamina = crons.filter((c) => c.path === "/api/cron/starrail:stamina").map((c) => c.schedule);

    expect(stamina.sort()).toEqual(Array.from({ length: 24 }, (_, hour) => `0 ${hour} * * *`).sort());
  });
});
