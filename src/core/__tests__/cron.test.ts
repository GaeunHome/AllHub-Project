import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, loggedText, mocksOf } from "@/dev/test-helpers";
import { EVERY_HOUR, type ModuleInfo } from "../module";

stubCoreEnv();

vi.mock("../notifications/service", { spy: true });
vi.mock("../announcements/service", { spy: true });
vi.mock("../auth/invites", { spy: true });
vi.mock("../status", () => ({ recordCronRun: vi.fn() }));
vi.mock("../cron-alerts", () => ({ alertCronProblems: vi.fn(), alertCronFailure: vi.fn(), alertStaleCrons: vi.fn() }));

const { runCron, runDueCrons } = await import("../cron");
const { cleanupNotifications } = mocksOf(await import("../notifications/service"), "cleanupNotifications");
const { cleanupAnnouncements } = mocksOf(await import("../announcements/service"), "cleanupAnnouncements");
const { cleanupInvites } = mocksOf(await import("../auth/invites"), "cleanupInvites");
const { recordCronRun } = mocksOf(await import("../status"), "recordCronRun");
const { alertCronProblems, alertCronFailure, alertStaleCrons } = mocksOf(await import("../cron-alerts"), "alertCronProblems", "alertCronFailure", "alertStaleCrons");
const { cleanupAudit } = mocksOf(await import("../audit"), "cleanupAudit");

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
  alertCronFailure.mockReset().mockResolvedValue(undefined);
  alertStaleCrons.mockReset().mockResolvedValue(undefined);
  cleanupAudit.mockClear();
});

describe("runCron", () => {
  it("沒帶或帶錯密鑰_401", async () => {
    const response = await runCron(new Request("https://hub.test/api/cron/demo:ok"), "demo:ok", tasks, []);
    expect(response.status).toBe(401);
  });

  it("用路徑參數指定排程_只跑那一個", async () => {
    const response = await runCron(authed(), "demo:ok", tasks, []);

    expect(await response.json()).toEqual({ results: { "demo:ok": "完成" } });
    expect(tasks["demo:boom"]).not.toHaveBeenCalled();
  });

  it("未知排程_404", async () => {
    const response = await runCron(authed(), "nope", tasks, []);
    expect(response.status).toBe(404);
  });

  it.each(["constructor", "toString", "hasOwnProperty", "valueOf", "__proto__"])("Object 原型上的名稱（%s）_當成未知排程回 404，什麼都不執行", async (name) => {
    const log = captureErrorLog();

    const response = await runCron(authed(), name, tasks, []);

    expect(response.status).toBe(404);
    expect((await response.json()).tasks).not.toContain(name);
    expect(tasks["demo:ok"]).not.toHaveBeenCalled();
    expect(tasks["demo:boom"]).not.toHaveBeenCalled();
    expect(cleanupNotifications).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("排程丟錯_回應只寫摘要_不帶錯誤原文（指定單一排程）", async () => {
    captureErrorLog();
    const response = await runCron(authed(), "demo:boom", tasks, []);
    const body = JSON.stringify(await response.json());

    expect(body).toContain("失敗（詳見伺服器 log）");
    expect(body).not.toContain("top_secret");
  });

  it("每種回應都是 private, no-store：摘要每次都要重跑，跟其他 API 一樣不讓瀏覽器與中間的快取存下來", async () => {
    captureErrorLog();
    const responses = [
      await runCron(new Request("https://hub.test/api/cron/demo:ok"), "demo:ok", tasks, []),
      await runCron(authed(), "nope", tasks, []),
      await runCron(authed(), "demo:ok", tasks, []),
      await runCron(authed(), "demo:boom", tasks, []),
    ];

    for (const response of responses) expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("排程丟錯_log 也只記錯誤種類_不帶錯誤原文", async () => {
    const log = captureErrorLog();

    await runCron(authed(), "demo:boom", tasks, []);

    expect(log).toHaveBeenCalled();
    const logged = loggedText(log);
    expect(logged).not.toContain("top_secret");
  });
});

describe("記下每個排程最後一次的結果", () => {
  it("跑完記下名稱 成功與摘要", async () => {
    await runCron(authed(), "demo:ok", tasks, []);

    expect(recordCronRun).toHaveBeenCalledWith(expect.objectContaining({ task: "demo:ok", ok: true, summary: "完成" }));
  });

  it("丟錯時記成失敗 只寫錯誤種類 不寫錯誤原文", async () => {
    captureErrorLog();

    await runCron(authed(), "demo:boom", tasks, []);

    const [run] = recordCronRun.mock.calls[0];
    expect(run).toMatchObject({ task: "demo:boom", ok: false });
    expect(run.summary).toContain("Error");
    expect(run.summary).not.toContain("top_secret");
  });

  it("未知的排程與密鑰不對都不記", async () => {
    await runCron(authed(), "demo:nope", tasks, []);
    await runCron(new Request("https://hub.test/api/cron"), "demo:ok", tasks, []);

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
  it("Vercel Cron 呼叫 /api/cron/hourly、手動跑一個用 /api/cron/<排程>：舊的 /api/cron?task= 與不帶名稱全部執行都已移除", () => {
    expect(existsSync(new URL("../../app/api/cron/route.ts", import.meta.url))).toBe(false);
    expect(existsSync(new URL("../../app/api/cron/[task]/route.ts", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../app/api/cron/hourly/route.ts", import.meta.url))).toBe(true);
  });
});

describe("core 自己的排程", () => {
  it("notifications:cleanup 由 core 合併進排程清單_src/app 只要傳模組的排程；結束很久的公告與失效很久的邀請也一起清（使用者要的，不另外佔一條排程）", async () => {
    const response = await runCron(authed(), "notifications:cleanup", tasks, []);

    expect(await response.json()).toEqual({ results: { "notifications:cleanup": "刪除 2 筆超過 14 天的網站通知，刪除 1 則結束超過 30 天的公告，刪除 3 個到期或撤銷超過 30 天的邀請" } });
    expect(cleanupNotifications).toHaveBeenCalledOnce();
    expect(cleanupAnnouncements).toHaveBeenCalledOnce();
    expect(cleanupInvites).toHaveBeenCalledOnce();
  });

  it("模組的排程不能蓋掉 core 的同名排程", async () => {
    const impostor = vi.fn().mockResolvedValue("模組的版本");

    const response = await runCron(authed(), "notifications:cleanup", { ...tasks, "notifications:cleanup": impostor }, []);

    expect(await response.json()).toEqual({ results: { "notifications:cleanup": "刪除 2 筆超過 14 天的網站通知，刪除 1 則結束超過 30 天的公告，刪除 3 個到期或撤銷超過 30 天的邀請" } });
    expect(impostor).not.toHaveBeenCalled();
  });
});

describe("runDueCrons：Vercel Cron 每個 UTC 小時呼叫一次，跑這個小時該跑的排程", () => {
  // 台北 00:40 是 UTC 16 點 時段一律照 UTC
  const AT_16 = new Date("2026-12-14T16:40:00Z");
  const MODULES = [
    {
      crons: [
        { id: "demo:first", label: "先跑", hours: [16] },
        { id: "demo:second", label: "後跑", hours: [4, 16] },
        { id: "demo:night", label: "晚上", hours: [22] },
        { id: "demo:manual", label: "只能手動跑", hours: [] },
      ],
    },
    { crons: [{ id: "other:hourly", label: "每小時", hours: EVERY_HOUR }] },
  ] satisfies Pick<ModuleInfo, "crons">[];
  // 登記的順序故意跟 info.ts 相反 執行順序照 info.ts
  const hourlyTasks = {
    "demo:second": vi.fn(),
    "demo:first": vi.fn(),
    "demo:night": vi.fn(),
    "demo:manual": vi.fn(),
    "other:hourly": vi.fn(),
  };

  beforeEach(() => {
    for (const task of Object.values(hourlyTasks)) task.mockReset().mockResolvedValue("完成");
  });

  /** 還沒結束的排程 測試決定什麼時候做完 */
  function pending() {
    let finish!: (summary: string) => void;
    const promise = new Promise<string>((resolve) => (finish = resolve));
    return { promise, finish };
  }

  it("沒帶或帶錯密鑰_401，什麼都不跑、不記也不檢查", async () => {
    const responses = [
      await runDueCrons(new Request("https://hub.test/api/cron/hourly"), hourlyTasks, MODULES, AT_16),
      await runDueCrons(new Request("https://hub.test/api/cron/hourly", { headers: { authorization: "Bearer wrong-secret-xxxxx" } }), hourlyTasks, MODULES, AT_16),
    ];

    expect(responses.map((response) => response.status)).toEqual([401, 401]);
    for (const task of Object.values(hourlyTasks)) expect(task).not.toHaveBeenCalled();
    expect(recordCronRun).not.toHaveBeenCalled();
    expect(alertStaleCrons).not.toHaveBeenCalled();
  });

  it("只跑 info.ts 登記在這個 UTC 小時的排程：每小時的每次都跑，其他小時的與只能手動跑的不跑", async () => {
    const response = await runDueCrons(authed(), hourlyTasks, MODULES, AT_16);

    expect(response.status).toBe(200);
    expect(Object.keys((await response.json()).results).sort()).toEqual(["demo:first", "demo:second", "other:hourly"]);
    expect(hourlyTasks["demo:night"]).not.toHaveBeenCalled();
    expect(hourlyTasks["demo:manual"]).not.toHaveBeenCalled();
  });

  it("同一個小時要看 UTC：UTC 4 點只跑排在 4 點的與每小時的", async () => {
    const response = await runDueCrons(authed(), hourlyTasks, MODULES, new Date("2026-12-14T04:59:59Z"));

    expect(Object.keys((await response.json()).results).sort()).toEqual(["demo:second", "other:hourly"]);
    expect(hourlyTasks["demo:first"]).not.toHaveBeenCalled();
  });

  it("core 自己的排程照 core 的時段：UTC 21 點清理舊通知、UTC 20 點清理操作紀錄，其他小時不跑", async () => {
    await runDueCrons(authed(), hourlyTasks, MODULES, new Date("2026-12-14T21:10:00Z"));
    expect(cleanupNotifications).toHaveBeenCalledOnce();
    expect(cleanupAudit).not.toHaveBeenCalled();

    await runDueCrons(authed(), hourlyTasks, MODULES, new Date("2026-12-14T20:10:00Z"));
    expect(cleanupAudit).toHaveBeenCalledOnce();
    expect(cleanupNotifications).toHaveBeenCalledOnce();

    await runDueCrons(authed(), hourlyTasks, MODULES, AT_16);
    expect(cleanupAudit).toHaveBeenCalledOnce();
    expect(cleanupNotifications).toHaveBeenCalledOnce();
  });

  it("模組的排程不能蓋掉 core 的同名排程", async () => {
    const impostor = vi.fn().mockResolvedValue("模組的版本");

    await runDueCrons(authed(), { ...hourlyTasks, "notifications:cleanup": impostor }, [...MODULES, { crons: [{ id: "notifications:cleanup", label: "冒名", hours: [21] }] }], new Date("2026-12-14T21:10:00Z"));

    expect(cleanupNotifications).toHaveBeenCalledOnce();
    expect(impostor).not.toHaveBeenCalled();
  });

  it("同一個模組的排程照 info.ts 的順序依序跑：前一個做完才開始下一個（理財的資產走勢要等固定收支記好）", async () => {
    const first = pending();
    hourlyTasks["demo:first"].mockReturnValue(first.promise);

    const running = runDueCrons(authed(), hourlyTasks, MODULES, AT_16);
    await vi.waitFor(() => expect(hourlyTasks["demo:first"]).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(hourlyTasks["demo:second"]).not.toHaveBeenCalled();

    first.finish("先跑的完成");
    await running;
    expect(hourlyTasks["demo:second"]).toHaveBeenCalledOnce();
  });

  it("不同模組的排程同時跑：一個模組還沒做完，另一個模組照樣開始", async () => {
    const first = pending();
    hourlyTasks["demo:first"].mockReturnValue(first.promise);

    const running = runDueCrons(authed(), hourlyTasks, MODULES, AT_16);
    await vi.waitFor(() => expect(hourlyTasks["other:hourly"]).toHaveBeenCalled());

    first.finish("先跑的完成");
    await running;
  });

  it("一個排程丟錯不影響其他排程：同一個模組後面的照跑、別的模組照跑，回應只寫摘要、不帶錯誤原文", async () => {
    captureErrorLog();
    hourlyTasks["demo:first"].mockRejectedValue(new Error("Cookie: ltoken_v2=v2_top_secret 無效"));

    const response = await runDueCrons(authed(), hourlyTasks, MODULES, AT_16);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.results).toEqual({ "demo:first": "失敗（詳見伺服器 log）", "demo:second": "完成", "other:hourly": "完成" });
    expect(JSON.stringify(body)).not.toContain("top_secret");
  });

  it("每個排程各自記一列結果：名稱、成功與否與摘要，失敗的只寫錯誤種類", async () => {
    captureErrorLog();
    hourlyTasks["demo:second"].mockRejectedValue(new Error("Cookie: ltoken_v2=v2_top_secret 無效"));

    await runDueCrons(authed(), hourlyTasks, MODULES, AT_16);

    const runs = recordCronRun.mock.calls.map(([run]) => run);
    expect(runs.map((run) => run.task).sort()).toEqual(["demo:first", "demo:second", "other:hourly"]);
    expect(runs.find((run) => run.task === "demo:first")).toMatchObject({ ok: true, summary: "完成" });
    const failed = runs.find((run) => run.task === "demo:second");
    expect(failed).toMatchObject({ ok: false, summary: expect.stringContaining("Error") });
    expect(failed.summary).not.toContain("top_secret");
  });

  it("排程丟錯時通知站長那一個排程失敗，只有錯誤種類；成功的不寄", async () => {
    captureErrorLog();
    hourlyTasks["other:hourly"].mockRejectedValue(new Error("Cookie: ltoken_v2=v2_top_secret 無效"));

    await runDueCrons(authed(), hourlyTasks, MODULES, AT_16);

    expect(alertCronFailure.mock.calls.map(([alert]) => alert.task)).toEqual(["other:hourly"]);
    const [alert] = alertCronFailure.mock.calls[0];
    expect(alert.failure).toContain("Error");
    expect(alert.failure).not.toContain("top_secret");
    expect(alert.plans["other:hourly"]).toEqual({ label: "每小時", hours: EVERY_HOUR });
  });

  it("太久沒跑每次呼叫只檢查一次、跟排程同時開始（排程被 300 秒上限砍掉也照樣檢查到），時段照 info.ts 與 core 的", async () => {
    const first = pending();
    hourlyTasks["demo:first"].mockReturnValue(first.promise);

    const running = runDueCrons(authed(), hourlyTasks, MODULES, AT_16);
    await vi.waitFor(() => expect(alertStaleCrons).toHaveBeenCalledOnce());
    first.finish("先跑的完成");
    await running;

    expect(alertStaleCrons).toHaveBeenCalledOnce();
    const [check] = alertStaleCrons.mock.calls[0];
    expect(check.now).toEqual(AT_16);
    expect(check.plans["demo:second"]).toEqual({ label: "後跑", hours: [4, 16] });
    expect(Object.keys(check.plans)).toEqual(expect.arrayContaining(["notifications:cleanup", "audit:cleanup"]));
    expect(alertCronProblems).not.toHaveBeenCalled();
  });

  it("回應是 private, no-store，跟其他排程的回應一樣", async () => {
    const responses = [await runDueCrons(new Request("https://hub.test/api/cron/hourly"), hourlyTasks, MODULES, AT_16), await runDueCrons(authed(), hourlyTasks, MODULES, AT_16)];

    for (const response of responses) expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("同一次呼叫的時間上限：Vercel 300 秒會砍掉整支，排程共用一個 deadline", () => {
  // 過了 deadline 只是不開始新的 已經送出的最慢一個 HoYoLAB 帳號約 60 秒 還要留時間寫結果與通知
  const LONGEST_IN_FLIGHT_MS = 60_000;
  const VERCEL_LIMIT_MS = 300_000;
  const START = new Date("2026-12-14T16:00:30Z");
  const MODULES = [
    {
      crons: [
        { id: "demo:first", label: "先跑", hours: [16] },
        { id: "demo:second", label: "後跑", hours: [16] },
      ],
    },
    { crons: [{ id: "other:hourly", label: "每小時", hours: EVERY_HOUR }] },
  ] satisfies Pick<ModuleInfo, "crons">[];
  const contextTasks = { "demo:first": vi.fn(), "demo:second": vi.fn(), "other:hourly": vi.fn() };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(START);
    for (const task of Object.values(contextTasks)) task.mockReset().mockResolvedValue("完成");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("每個排程收到同一個 deadline：從開始算，留得下已經送出的請求與寫結果，還在 300 秒內", async () => {
    await runDueCrons(authed(), contextTasks, MODULES);

    const deadlines = Object.values(contextTasks).map((task) => task.mock.calls[0][0].deadline as number);
    expect(new Set(deadlines).size).toBe(1);
    expect(deadlines[0]).toBeGreaterThan(START.getTime());
    expect(deadlines[0] + LONGEST_IN_FLIGHT_MS).toBeLessThan(START.getTime() + VERCEL_LIMIT_MS);
  });

  it("同一個模組前面的排程用掉的時間，後面的就少了：後面的開始時剩下的，是前面那個開始時剩下的減掉它用掉的", async () => {
    const remaining: Record<string, number> = {};
    contextTasks["demo:first"].mockImplementation(async ({ deadline }: { deadline: number }) => {
      remaining.first = deadline - Date.now();
      vi.setSystemTime(Date.now() + 150_000);
      return "用掉 150 秒";
    });
    contextTasks["demo:second"].mockImplementation(async ({ deadline }: { deadline: number }) => {
      remaining.second = deadline - Date.now();
      return "完成";
    });

    await runDueCrons(authed(), contextTasks, MODULES);

    expect(remaining.second).toBe(remaining.first - 150_000);
  });

  it("手動跑一個排程也帶同樣的時間上限", async () => {
    await runCron(authed(), "demo:first", contextTasks, MODULES);

    const [context] = contextTasks["demo:first"].mock.calls[0];
    expect(context.deadline).toBeGreaterThan(START.getTime());
    expect(context.deadline + LONGEST_IN_FLIGHT_MS).toBeLessThan(START.getTime() + VERCEL_LIMIT_MS);
  });
});
