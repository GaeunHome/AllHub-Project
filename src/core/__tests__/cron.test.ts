import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, loggedText, mocksOf } from "@/dev/test-helpers";
import type { ModuleInfo } from "../module";

stubCoreEnv();

vi.mock("../notifications/service", { spy: true });
vi.mock("../announcements/service", { spy: true });
vi.mock("../auth/invites", { spy: true });
vi.mock("../status", () => ({ recordCronRun: vi.fn() }));
vi.mock("../cron-alerts", () => ({ alertCronProblems: vi.fn() }));

const { runCron } = await import("../cron");
const { cleanupNotifications } = mocksOf(await import("../notifications/service"), "cleanupNotifications");
const { cleanupAnnouncements } = mocksOf(await import("../announcements/service"), "cleanupAnnouncements");
const { cleanupInvites } = mocksOf(await import("../auth/invites"), "cleanupInvites");
const { recordCronRun } = mocksOf(await import("../status"), "recordCronRun");
const { alertCronProblems } = mocksOf(await import("../cron-alerts"), "alertCronProblems");

const tasks = {
  "demo:ok": vi.fn(),
  "demo:boom": vi.fn(),
};

const authed = (url = "https://hub.test/api/cron") => new Request(url, { headers: { authorization: `Bearer ${"c".repeat(16)}` } });

beforeEach(() => {
  tasks["demo:ok"].mockReset().mockResolvedValue("完成");
  tasks["demo:boom"].mockReset().mockRejectedValue(new Error("Cookie: ltoken_v2=v2_top_secret 無效"));
  cleanupNotifications.mockReset().mockResolvedValue("刪除 2 筆超過 14 天的網站通知");
  cleanupAnnouncements.mockReset().mockResolvedValue("刪除 1 則結束超過 30 天的公告");
  cleanupInvites.mockReset().mockResolvedValue("刪除 3 個到期或撤銷超過 30 天的邀請");
  recordCronRun.mockReset().mockResolvedValue(undefined);
  alertCronProblems.mockReset().mockResolvedValue(undefined);
});

describe("runCron", () => {
  it("沒帶或帶錯密鑰_401", async () => {
    const response = await runCron(new Request("https://hub.test/api/cron/demo:ok"), "demo:ok", tasks);
    expect(response.status).toBe(401);
  });

  it("用路徑參數指定排程_只跑那一個", async () => {
    const response = await runCron(authed(), "demo:ok", tasks);

    expect(await response.json()).toEqual({ results: { "demo:ok": "完成" } });
    expect(tasks["demo:boom"]).not.toHaveBeenCalled();
  });

  it("未知排程_404", async () => {
    const response = await runCron(authed(), "nope", tasks);
    expect(response.status).toBe(404);
  });

  it.each(["constructor", "toString", "hasOwnProperty", "valueOf", "__proto__"])("Object 原型上的名稱（%s）_當成未知排程回 404，什麼都不執行", async (name) => {
    const log = captureErrorLog();

    const response = await runCron(authed(), name, tasks);

    expect(response.status).toBe(404);
    expect((await response.json()).tasks).not.toContain(name);
    expect(tasks["demo:ok"]).not.toHaveBeenCalled();
    expect(tasks["demo:boom"]).not.toHaveBeenCalled();
    expect(cleanupNotifications).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("排程丟錯_回應只寫摘要_不帶錯誤原文（指定單一排程）", async () => {
    captureErrorLog();
    const response = await runCron(authed(), "demo:boom", tasks);
    const body = JSON.stringify(await response.json());

    expect(body).toContain("失敗（詳見伺服器 log）");
    expect(body).not.toContain("top_secret");
  });

  it("每種回應都是 private, no-store：摘要每次都要重跑，跟其他 API 一樣不讓瀏覽器與中間的快取存下來", async () => {
    captureErrorLog();
    const responses = [
      await runCron(new Request("https://hub.test/api/cron/demo:ok"), "demo:ok", tasks),
      await runCron(authed(), "nope", tasks),
      await runCron(authed(), "demo:ok", tasks),
      await runCron(authed(), "demo:boom", tasks),
    ];

    for (const response of responses) expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("排程丟錯_log 也只記錯誤種類_不帶錯誤原文", async () => {
    const log = captureErrorLog();

    await runCron(authed(), "demo:boom", tasks);

    expect(log).toHaveBeenCalled();
    const logged = loggedText(log);
    expect(logged).not.toContain("top_secret");
  });
});

describe("記下每個排程最後一次的結果", () => {
  it("跑完記下名稱 成功與摘要", async () => {
    await runCron(authed(), "demo:ok", tasks);

    expect(recordCronRun).toHaveBeenCalledWith(expect.objectContaining({ task: "demo:ok", ok: true, summary: "完成" }));
  });

  it("丟錯時記成失敗 只寫錯誤種類 不寫錯誤原文", async () => {
    captureErrorLog();

    await runCron(authed(), "demo:boom", tasks);

    const [run] = recordCronRun.mock.calls[0];
    expect(run).toMatchObject({ task: "demo:boom", ok: false });
    expect(run.summary).toContain("Error");
    expect(run.summary).not.toContain("top_secret");
  });

  it("未知的排程與密鑰不對都不記", async () => {
    await runCron(authed(), "demo:nope", tasks);
    await runCron(new Request("https://hub.test/api/cron"), "demo:ok", tasks);

    expect(recordCronRun).not.toHaveBeenCalled();
  });
});

describe("排程出問題時通知站長", () => {
  const MODULES = [{ id: "demo", name: "示範", href: "/demo", description: "", icon: "/icons/ui/bell.svg", crons: [{ id: "demo:ok", label: "示範排程", hours: [16] }] }] satisfies ModuleInfo[];

  it("丟錯時通知站長，失敗的摘要只有錯誤種類、不帶錯誤原文", async () => {
    captureErrorLog();

    await runCron(authed(), "demo:boom", tasks, MODULES);

    const [alert] = alertCronProblems.mock.calls[0];
    expect(alert).toMatchObject({ task: "demo:boom", failure: expect.stringContaining("Error") });
    expect(alert.failure).not.toContain("top_secret");
  });

  it("跑完一個排程就順便檢查其他排程太久沒跑：排程的名稱與時段照模組 info.ts 的 crons，core 自己的排程也算", async () => {
    await runCron(authed(), "demo:ok", tasks, MODULES);

    const [alert] = alertCronProblems.mock.calls[0];
    expect(alert).toMatchObject({ task: "demo:ok", failure: null });
    expect(alert.plans["demo:ok"]).toEqual({ label: "示範排程", hours: [16] });
    expect(Object.keys(alert.plans)).toEqual(expect.arrayContaining(["notifications:cleanup", "audit:cleanup"]));
  });

  it("未知的排程與密鑰不對都不檢查", async () => {
    await runCron(authed(), "demo:nope", tasks, MODULES);
    await runCron(new Request("https://hub.test/api/cron"), "demo:ok", tasks, MODULES);

    expect(alertCronProblems).not.toHaveBeenCalled();
  });
});

describe("排程網址", () => {
  it("只有 /api/cron/<排程> 一種寫法：舊的 /api/cron?task= 與不帶名稱全部執行都已移除", () => {
    expect(existsSync(new URL("../../app/api/cron/route.ts", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../../app/api/cron/[task]/route.ts", import.meta.url))).toBe(true);
  });
});

describe("core 自己的排程", () => {
  it("notifications:cleanup 由 core 合併進排程清單_src/app 只要傳模組的排程；結束很久的公告與失效很久的邀請也一起清（使用者要的，不另外佔一條排程）", async () => {
    const response = await runCron(authed(), "notifications:cleanup", tasks);

    expect(await response.json()).toEqual({ results: { "notifications:cleanup": "刪除 2 筆超過 14 天的網站通知，刪除 1 則結束超過 30 天的公告，刪除 3 個到期或撤銷超過 30 天的邀請" } });
    expect(cleanupNotifications).toHaveBeenCalledOnce();
    expect(cleanupAnnouncements).toHaveBeenCalledOnce();
    expect(cleanupInvites).toHaveBeenCalledOnce();
  });

  it("模組的排程不能蓋掉 core 的同名排程", async () => {
    const impostor = vi.fn().mockResolvedValue("模組的版本");

    const response = await runCron(authed(), "notifications:cleanup", { ...tasks, "notifications:cleanup": impostor });

    expect(await response.json()).toEqual({ results: { "notifications:cleanup": "刪除 2 筆超過 14 天的網站通知，刪除 1 則結束超過 30 天的公告，刪除 3 個到期或撤銷超過 30 天的邀請" } });
    expect(impostor).not.toHaveBeenCalled();
  });

  it("vercel.json 每天呼叫一次 notifications:cleanup_時段跟其他每天一次的排程錯開", () => {
    const { crons } = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string; schedule: string }[] };
    // 每小時跑的排程是同一個路徑每個小時各一條 每個小時都有 錯不開
    const daily = crons.filter((c) => crons.filter((other) => other.path === c.path).length === 1);
    const cleanup = daily.find((c) => c.path === "/api/cron/notifications:cleanup");

    expect(cleanup).toBeDefined();
    const [minute, hour, ...rest] = cleanup!.schedule.split(" ");
    expect([minute, hour].every((v) => /^\d+$/.test(v))).toBe(true);
    expect(rest).toEqual(["*", "*", "*"]);
    // Hobby 方案只保證在設定的那個小時內觸發 所以要排在沒有其他每天一次排程的小時
    const otherHours = daily.filter((c) => c !== cleanup).map((c) => c.schedule.split(" ")[1]);
    expect(otherHours).not.toContain(hour);
  });
});
