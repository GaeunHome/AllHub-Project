import { Fragment, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_SESSION, requireOwner } from "@/dev/session-stub";
import { mocksOf, textOf } from "@/dev/test-helpers";
import type { ModuleInfo } from "../../module";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/navigation", () => import("@/dev/navigation-stub"));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("../cached", () => ({ cachedUsers: vi.fn(), cachedInvites: vi.fn() }));
vi.mock("../../announcements/cached", () => ({ cachedAnnouncements: vi.fn() }));
vi.mock("../../status", () => ({ listStatus: vi.fn() }));
vi.mock("../service", () => ({ listLastSeen: vi.fn(), listLockedUsers: vi.fn(), listModuleDenials: vi.fn(), listRecentAuditLogs: vi.fn() }));
// 視窗關著時不算繪內容 換掉才看得到建立邀請與重設密碼的表單
vi.mock("../../ui/dialog", { spy: true });
vi.mock("../actions", () => ({
  createInviteAction: vi.fn(),
  revokeInviteAction: vi.fn(),
  setUserDisabledAction: vi.fn(),
  deleteUserAction: vi.fn(),
  unlockUserAction: vi.fn(),
  setModuleAccessAction: vi.fn(),
  createResetLinkAction: vi.fn(),
  createAnnouncementAction: vi.fn(),
  updateAnnouncementAction: vi.fn(),
  deleteAnnouncementAction: vi.fn(),
}));

const cached = mocksOf(await import("../cached"), "cachedUsers", "cachedInvites");
const announcements = mocksOf(await import("../../announcements/cached"), "cachedAnnouncements");
const status = mocksOf(await import("../../status"), "listStatus");
const service = mocksOf(await import("../service"), "listLastSeen", "listLockedUsers", "listModuleDenials", "listRecentAuditLogs");
const { AdminActions, AdminOverview, AdminPage, AnnouncementSection, InviteSection, UserConsole } = await import("../admin-page");
const { Dialog } = await import("../../ui/dialog");

const DAY = 86_400_000;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs);
const MEMBER_ID = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
const DISABLED_ID = "3b4c5d6e-7f8a-4b9c-8d0e-1f2a3b4c5d6e";
const MODULES: ModuleInfo[] = [
  { id: "twitch", name: "Twitch", href: "/twitch", description: "追蹤主播", icon: "/icons/brands/twitch.svg" },
  { id: "savings", name: "理財", href: "/savings", description: "記帳", icon: "/icons/ui/wallet.svg", services: [{ id: "savings:quotes", label: "證交所 收盤價" }] },
  { id: "weather", name: "天氣", href: "/", description: "只有首頁卡片", icon: "/icons/ui/cloud-sun.svg", homeOnly: true },
];
const TASKS = ["savings:recurring", "weather:rain"];

const invite = (overrides: Record<string, unknown>) => ({
  id: 1,
  note: null,
  createdBy: "alice",
  createdAt: at(-DAY),
  expiresAt: at(DAY),
  maxUses: 5,
  usedCount: 0,
  revokedAt: null,
  deniedModules: [],
  ...overrides,
});

const html = (node: unknown) => renderToStaticMarkup(node as ReactElement);
const consoleFor = async (user?: string) => html(await UserConsole({ modules: MODULES, searchParams: Promise.resolve(user ? { user } : {}) }));
/** 面板以外的部分 也就是使用者表格 */
const tableOf = (markup: string) => markup.split("<aside")[0];
/** 面板 沒選人時是空字串 */
const panelOf = (markup: string) => (markup.includes("<aside") ? markup.slice(markup.indexOf("<aside")) : "");
/** 表格裡某個人的那一列 自己那一列的名稱後面還接著你 */
const rowOf = (markup: string, name: string) => tableOf(markup).split("<tr").find((row) => new RegExp(`>${name}[<（]`).test(row))!;
const overview = async () => html(await AdminOverview({ modules: MODULES, tasks: TASKS }));
const hiddenUserId = (markup: string, id: string) => new RegExp(`name="userId"[^>]*value="${id}"|value="${id}"[^>]*name="userId"`).test(markup);

beforeEach(() => {
  requireOwner.mockReset();
  cached.cachedUsers.mockReset().mockResolvedValue([
    { id: TEST_SESSION.id, username: "alice", nickname: null, avatar: null, role: "owner", createdAt: new Date("2026-01-02T03:04:00Z"), disabledAt: null },
    { id: MEMBER_ID, username: "bob", nickname: "小明", avatar: null, role: "member", createdAt: new Date("2026-10-01T00:00:00Z"), disabledAt: null },
    { id: DISABLED_ID, username: "carol", nickname: null, avatar: null, role: "member", createdAt: new Date("2026-10-02T00:00:00Z"), disabledAt: new Date("2026-10-05T00:00:00Z") },
  ]);
  cached.cachedInvites.mockReset().mockResolvedValue([]);
  announcements.cachedAnnouncements.mockReset().mockResolvedValue([]);
  status.listStatus.mockReset().mockResolvedValue({ services: [], cron: [] });
  service.listLockedUsers.mockReset().mockResolvedValue([]);
  service.listLastSeen.mockReset().mockResolvedValue(new Map());
  service.listModuleDenials.mockReset().mockResolvedValue([]);
  service.listRecentAuditLogs.mockReset().mockResolvedValue([]);
  vi.mocked(Dialog).mockImplementation(({ children }) => createElement(Fragment, null, children));
});

describe("管理頁：每一區都先確認是站長", () => {
  it("成員打開這一頁時導回首頁，不讀任何資料", async () => {
    requireOwner.mockRejectedValue(new Error("NEXT_REDIRECT:/"));

    await expect(UserConsole({ modules: MODULES, searchParams: Promise.resolve({ user: MEMBER_ID }) })).rejects.toThrow("NEXT_REDIRECT:/");
    await expect(AdminOverview({ modules: MODULES, tasks: TASKS })).rejects.toThrow("NEXT_REDIRECT:/");
    await expect(AdminActions({ modules: MODULES })).rejects.toThrow("NEXT_REDIRECT:/");
    await expect(InviteSection({ modules: MODULES })).rejects.toThrow("NEXT_REDIRECT:/");
    await expect(AnnouncementSection()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(cached.cachedUsers).not.toHaveBeenCalled();
    expect(cached.cachedInvites).not.toHaveBeenCalled();
    expect(status.listStatus).not.toHaveBeenCalled();
    expect(service.listLockedUsers).not.toHaveBeenCalled();
    expect(service.listRecentAuditLogs).not.toHaveBeenCalled();
  });

  it("一開始的外框（成員也會先看到）沒有權限與功能開關的字，也沒有建立邀請、發布公告的按鈕", () => {
    requireOwner.mockReturnValue(new Promise(() => {}));

    const text = textOf(html(AdminPage({ modules: MODULES, tasks: TASKS, searchParams: Promise.resolve({}) })));

    for (const word of ["權限", "可以用的功能", "建立邀請連結", "發布公告"]) expect(text).not.toContain(word);
  });
});

describe("管理頁：使用者表格", () => {
  it("列出每個人的名稱與角色；自己那一列標出（你）", async () => {
    const markup = await consoleFor();
    const text = textOf(tableOf(markup));

    expect(text).toContain("alice（你）");
    expect(text).toContain("站長");
    expect(text).toContain("成員");
    expect(panelOf(markup)).toBe("");
  });

  it("同時顯示暱稱與帳號名稱；站長不能幫別人改暱稱", async () => {
    const markup = await consoleFor();

    expect(textOf(rowOf(markup, "小明"))).toContain("bob");
    expect(markup).not.toMatch(/name="nickname"/);
  });

  it("已停用的人標出已停用", async () => {
    expect(textOf(rowOf(await consoleFor(), "carol"))).toContain("已停用");
  });

  it("可以用的功能寫幾個能用：關掉一個是 2 / 3，都能用寫全部，站長一律全部", async () => {
    service.listModuleDenials.mockResolvedValue([
      { userId: MEMBER_ID, moduleId: "savings" },
      { userId: TEST_SESSION.id, moduleId: "savings" },
    ]);

    const markup = await consoleFor();

    expect(textOf(rowOf(markup, "小明"))).toContain("2 / 3");
    expect(textOf(rowOf(markup, "carol"))).toContain("全部");
    expect(textOf(rowOf(markup, "alice"))).toContain("全部");
  });

  it("點一列打開那個人的面板：每一列連到 ?user=<他的 id>", async () => {
    expect(rowOf(await consoleFor(), "小明")).toContain(`href="/admin?user=${MEMBER_ID}"`);
  });
});

describe("管理頁：最後上線（使用者要的：看每個成員多久沒來，方便清掉不用的帳號）", () => {
  it("每個人寫出最後上線多久以前；每小時最多記一次，一小時內的寫成 1 小時內", async () => {
    service.listLastSeen.mockResolvedValue(
      new Map([
        [TEST_SESSION.id, at(-20 * 60_000)],
        [MEMBER_ID, at(-3 * DAY - 60_000)],
      ]),
    );

    const markup = await consoleFor();

    expect(textOf(rowOf(markup, "alice"))).toContain("1 小時內");
    expect(textOf(rowOf(markup, "小明"))).toContain("3 天前");
  });

  it("還沒有紀錄的人寫出來，不是空白", async () => {
    expect(textOf(rowOf(await consoleFor(), "carol"))).toContain("還沒有上線紀錄");
  });

  it("最後上線每次直接讀，不走使用者清單的快取", async () => {
    await consoleFor();

    expect(service.listLastSeen).toHaveBeenCalled();
  });

  it("面板裡也寫出最後上線", async () => {
    service.listLastSeen.mockResolvedValue(new Map([[MEMBER_ID, at(-3 * DAY - 60_000)]]));

    expect(textOf(panelOf(await consoleFor(MEMBER_ID)))).toContain("最後上線3 天前");
  });
});

describe("管理頁：一個人的面板（點一列打開，一個面板做完一個人的事）", () => {
  it("網址的 user 不是清單裡的人（亂改或已經刪掉）_不出現面板", async () => {
    expect(panelOf(await consoleFor("9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f"))).toBe("");
    expect(panelOf(await consoleFor("not-a-user"))).toBe("");
    expect(service.listRecentAuditLogs).not.toHaveBeenCalled();
  });

  it("寫出名稱、角色、帳號與建立時間；停用的人另外寫出停用時間", async () => {
    const bob = textOf(panelOf(await consoleFor(MEMBER_ID)));
    const carol = textOf(panelOf(await consoleFor(DISABLED_ID)));

    expect(bob).toContain("小明");
    expect(bob).toContain("bob");
    expect(bob).toContain("成員");
    expect(bob).toContain("建立於2026/10/1 08:00");
    expect(carol).toContain("停用於2026/10/5 08:00");
  });

  it("自己的面板：看得到建立時間，沒有停用、刪除與重設密碼", async () => {
    const panel = panelOf(await consoleFor(TEST_SESSION.id));

    expect(textOf(panel)).toContain("2026/1/2 11:04");
    expect(hiddenUserId(panel, TEST_SESSION.id)).toBe(false);
    for (const word of ["停用", "刪除", "重設密碼"]) expect(textOf(panel)).not.toContain(word);
  });

  it("其他人可以停用或刪除，送出的是那個人的 id；已停用的可以恢復", async () => {
    const bob = panelOf(await consoleFor(MEMBER_ID));
    const carol = panelOf(await consoleFor(DISABLED_ID));

    expect(hiddenUserId(bob, MEMBER_ID)).toBe(true);
    expect(textOf(bob)).toContain("停用帳號");
    expect(textOf(bob)).toContain("刪除帳號與資料");
    expect(textOf(carol)).toContain("已停用");
    expect(textOf(carol)).toContain("恢復帳號");
    expect(textOf(carol)).toContain("刪除帳號與資料");
  });
});

describe("管理頁：重設密碼連結（成員忘記密碼時站長在這裡產生，不用到電腦上連正式資料庫）", () => {
  it("其他人的面板有「產生重設密碼連結」，送出的是那個人的 id；自己與已停用的人沒有", async () => {
    const bob = panelOf(await consoleFor(MEMBER_ID));

    expect(textOf(bob)).toContain("產生重設密碼連結");
    expect(hiddenUserId(bob, MEMBER_ID)).toBe(true);
    expect(panelOf(await consoleFor(TEST_SESSION.id))).not.toContain("重設密碼");
    expect(panelOf(await consoleFor(DISABLED_ID))).not.toContain("重設密碼");
  });
});

describe("管理頁：可以用的功能（面板裡每個功能一個開關）", () => {
  /** 面板裡某個人某個功能的開關 */
  const switchOf = (markup: string, label: string) => markup.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))![0];
  const DISABLED = /\sdisabled=""/;

  it("每個功能一個開關，含只有首頁卡片的天氣", async () => {
    const panel = panelOf(await consoleFor(MEMBER_ID));

    expect(panel.match(/role="switch"/g)).toHaveLength(MODULES.length);
    for (const name of ["Twitch", "理財", "天氣"]) expect(textOf(panel)).toContain(name);
  });

  it("預設全部打開；被關掉的功能是關的", async () => {
    service.listModuleDenials.mockResolvedValue([{ userId: MEMBER_ID, moduleId: "savings" }]);

    const panel = panelOf(await consoleFor(MEMBER_ID));

    expect(switchOf(panel, "小明：理財")).not.toContain("checked");
    expect(switchOf(panel, "小明：Twitch")).toContain("checked");
    expect(switchOf(panelOf(await consoleFor(DISABLED_ID)), "carol：理財")).toContain("checked");
  });

  it("站長的開關都打開而且不能改；就算資料庫有紀錄也一樣", async () => {
    service.listModuleDenials.mockResolvedValue([{ userId: TEST_SESSION.id, moduleId: "savings" }]);

    const box = switchOf(panelOf(await consoleFor(TEST_SESSION.id)), "alice：理財");

    expect(box).toContain("checked");
    expect(box).toMatch(DISABLED);
  });

  it("成員的開關可以改", async () => {
    expect(switchOf(panelOf(await consoleFor(MEMBER_ID)), "小明：理財")).not.toMatch(DISABLED);
  });
});

describe("管理頁：面板裡最近的操作", () => {
  const row = (action: string, module: string, outcome: "success" | "failure" = "success") => ({
    id: Math.random(),
    createdAt: new Date("2026-12-03T02:32:00Z"),
    batchId: "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f",
    actorId: MEMBER_ID,
    actorName: "bob",
    ip: "203.0.113.5",
    module,
    action,
    outcome,
    target: null,
    detail: null,
    attempts: 1,
    mergeKey: null,
  });

  it("讀那個人自己的最近幾筆，功能寫成中文名稱，時間是台北時間", async () => {
    service.listRecentAuditLogs.mockResolvedValue([row("記一筆", "savings"), row("登入成功", "auth")]);

    const text = textOf(panelOf(await consoleFor(MEMBER_ID)));

    expect(service.listRecentAuditLogs).toHaveBeenCalledWith(MEMBER_ID, expect.any(Number));
    expect(text).toContain("理財：記一筆");
    expect(text).toContain("帳號：登入成功");
    expect(text).toContain("12/3 10:32");
  });

  it("失敗的那一筆標出失敗", async () => {
    service.listRecentAuditLogs.mockResolvedValue([row("改密碼", "auth", "failure")]);

    expect(textOf(panelOf(await consoleFor(MEMBER_ID)))).toContain("失敗");
  });

  it("最後連到操作紀錄頁，帶上這個人的篩選", async () => {
    expect(panelOf(await consoleFor(MEMBER_ID))).toContain('href="/admin/logs?actor=bob"');
  });
});

describe("管理頁：登入鎖定", () => {
  it("被鎖定的帳號：表格那一列標出鎖定中，面板寫「鎖定中，到 HH:mm」（台北時間）與「解除鎖定」；鎖定狀態每次直接讀，不走快取", async () => {
    service.listLockedUsers.mockResolvedValue([{ id: MEMBER_ID, lockedUntil: new Date("2026-10-08T07:45:00Z") }]);

    const markup = await consoleFor(MEMBER_ID);
    const panel = textOf(panelOf(markup));

    expect(service.listLockedUsers).toHaveBeenCalledWith(expect.any(Date));
    expect(textOf(rowOf(markup, "小明"))).toContain("鎖定中");
    expect(panel).toContain("鎖定中，到 15:45");
    expect(panel.match(/解除鎖定/g)).toHaveLength(1);
  });

  it("沒有被鎖定的帳號_沒有鎖定標示，也沒有解除鎖定", async () => {
    const text = textOf(await consoleFor(MEMBER_ID));

    expect(text).not.toContain("鎖定中");
    expect(text).not.toContain("解除鎖定");
  });

  it("自己不顯示鎖定標示與解除鎖定（站長被鎖時本來就進不了管理頁）", async () => {
    service.listLockedUsers.mockResolvedValue([{ id: TEST_SESSION.id, lockedUntil: new Date("2026-10-08T08:00:00Z") }]);

    const markup = await consoleFor(TEST_SESSION.id);

    expect(textOf(markup)).not.toContain("鎖定中");
    expect(hiddenUserId(markup, TEST_SESSION.id)).toBe(false);
    expect(textOf(await overview())).not.toContain("鎖定中");
  });
});

describe("管理頁：最上面一排系統健康", () => {
  const AT = new Date("2026-11-05T05:20:00Z");

  it("排程與外部服務寫正常數／總數，有問題的扣掉並寫幾個有問題；兩格都連到系統狀態頁", async () => {
    status.listStatus.mockResolvedValue({
      services: [{ service: "savings:quotes", lastOkAt: null, lastErrorAt: AT, lastError: "讀不到收盤價" }],
      cron: [{ task: "savings:recurring", lastRunAt: new Date(), durationMs: 100, ok: true, summary: "記了 0 筆" }],
    });

    const markup = await overview();
    const tiles = textOf(markup.slice(0, markup.indexOf("</ul>")), { spaced: true });

    // 排程是登記的兩個加上 core 自己的兩個 還沒有紀錄的不算異常
    expect(tiles).toContain("排程 正常 4 / 4");
    expect(tiles).toContain("外部服務 1 個有問題 0 / 1");
    expect(markup.match(/href="\/admin\/status"/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it("使用者寫人數，有人被鎖定時寫鎖定幾個；有效邀請寫數量與最近一個幾天後到期", async () => {
    service.listLockedUsers.mockResolvedValue([{ id: MEMBER_ID, lockedUntil: at(60_000) }]);
    cached.cachedInvites.mockResolvedValue([invite({ id: 1, expiresAt: at(2 * DAY + 60_000) }), invite({ id: 2, expiresAt: at(9 * DAY) }), invite({ id: 3, expiresAt: at(-1000) })]);

    const tiles = textOf(await overview(), { spaced: true });

    expect(tiles).toContain("使用者 1 個鎖定中 3");
    expect(tiles).toMatch(/有效邀請 2 最近一個 [23] 天後到期/);
  });

  it("沒有人被鎖定時使用者那一格不寫鎖定；沒有有效邀請時寫 0", async () => {
    const tiles = textOf(await overview(), { spaced: true });

    expect(tiles).not.toContain("鎖定");
    expect(tiles).toContain("有效邀請 0");
  });
});

describe("管理頁：有問題時下面多一條提示", () => {
  it("都沒事時提示列不出現", async () => {
    expect(await overview()).not.toContain("要注意");
  });

  it("外部服務或排程有問題_寫出是哪一個與原因，看詳情到系統狀態頁", async () => {
    status.listStatus.mockResolvedValue({
      services: [{ service: "savings:quotes", lastOkAt: null, lastErrorAt: new Date(), lastError: "讀不到收盤價" }],
      cron: [{ task: "weather:rain", lastRunAt: new Date(), durationMs: 100, ok: false, summary: "失敗：TypeError" }],
    });

    const markup = await overview();
    const strip = markup.slice(markup.indexOf("要注意"));

    expect(textOf(strip)).toContain("證交所 收盤價讀不到收盤價");
    expect(textOf(strip)).toContain("weather:rain失敗：TypeError");
    expect(textOf(strip)).toContain("看詳情");
    expect(strip).toContain('href="/admin/status"');
  });

  it("有人被鎖定時寫出名字與到幾點（台北時間），可以直接解除鎖定", async () => {
    service.listLockedUsers.mockResolvedValue([{ id: MEMBER_ID, lockedUntil: new Date("2026-11-04T02:30:00Z") }]);

    const markup = await overview();

    expect(textOf(markup)).toContain("小明鎖定中，到 10:30");
    expect(textOf(markup)).toContain("解除鎖定");
    expect(hiddenUserId(markup, MEMBER_ID)).toBe(true);
  });
});

describe("管理頁：頁首的發布公告與建立邀請連結", () => {
  it("兩個按鈕都在頁首", async () => {
    const text = textOf(html(await AdminActions({ modules: MODULES })));

    expect(text).toContain("發布公告");
    expect(text).toContain("建立邀請連結");
  });

  it("建立邀請的表單：期限 1／7／30 天、次數 1／5／10 次、備註", async () => {
    const markup = html(await AdminActions({ modules: MODULES }));

    for (const days of ["1", "7", "30"]) expect(markup).toMatch(new RegExp(`<input[^>]*name="days"[^>]*value="${days}"|<input[^>]*value="${days}"[^>]*name="days"`));
    for (const uses of ["1", "5", "10"]) expect(markup).toMatch(new RegExp(`<input[^>]*name="uses"[^>]*value="${uses}"|<input[^>]*value="${uses}"[^>]*name="uses"`));
    expect(markup).toMatch(/name="note"/);
  });

  it("建立邀請時每個功能都要選：一開始都沒勾，站長決定了才產生連結", async () => {
    const markup = html(await AdminActions({ modules: MODULES }));

    const boxes = [...markup.matchAll(/<input[^>]*type="checkbox"[^>]*name="modules"[^>]*>/g)].map((m) => m[0]);
    expect(boxes.length).toBe(MODULES.length);
    expect(boxes.filter((box) => box.includes("checked"))).toEqual([]);
  });
});

describe("管理頁：邀請", () => {
  it("邀請清單寫出開放了哪些功能：有限制的列出名稱，舊的邀請是全部功能", async () => {
    cached.cachedInvites.mockResolvedValue([invite({ id: 21, deniedModules: ["twitch"] }), invite({ id: 22 })]);

    const text = textOf(html(await InviteSection({ modules: MODULES })));

    expect(text).toContain("開放：全部功能");
    expect(text).toContain("開放：理財、天氣");
  });

  // 使用者覺得建立表單下面直接接著清單很醜 選了清單為主 已失效的收起來
  it("有效的列在上面、可以撤銷；用完、過期、撤銷的收在「已失效（3）」裡，寫出各自的狀態、不能撤銷", async () => {
    cached.cachedInvites.mockResolvedValue([
      invite({ id: 11, note: "給小明", usedCount: 1 }),
      invite({ id: 12, expiresAt: at(-1000) }),
      invite({ id: 13, revokedAt: at(-1000) }),
      invite({ id: 14, usedCount: 5 }),
    ]);

    const markup = html(await InviteSection({ modules: MODULES }));
    const folded = markup.slice(markup.indexOf("<details"));

    expect(markup.indexOf("給小明")).toBeLessThan(markup.indexOf("<details"));
    expect(textOf(markup)).toContain("已用 1／5 次");
    expect(textOf(folded)).toContain("已失效（3）");
    for (const label of ["已過期", "已撤銷", "已用完"]) expect(textOf(folded)).toContain(label);
    expect(markup).toMatch(/name="inviteId"[^>]*value="11"|value="11"[^>]*name="inviteId"/);
    for (const id of ["12", "13", "14"]) expect(markup).not.toMatch(new RegExp(`name="inviteId"[^>]*value="${id}"|value="${id}"[^>]*name="inviteId"`));
  });

  it("沒有失效的邀請時不出現「已失效」", async () => {
    cached.cachedInvites.mockResolvedValue([invite({ id: 11 })]);

    expect(html(await InviteSection({ modules: MODULES }))).not.toContain("已失效");
  });
});

describe("管理頁的外框", () => {
  it("寬螢幕：邀請連結與公告兩欄等寬；排欄不靠第幾個子元素", () => {
    const page = AdminPage({ modules: MODULES, tasks: TASKS, searchParams: Promise.resolve({}) }) as ReactElement<{ className: string; children: ReactNode[] }>;
    const children = page.props.children.filter(isValidElement) as ReactElement<{ className?: string; children?: ReactNode }>[];
    const classes = [page.props.className, ...children.map((child) => child.props.className ?? "")].join(" ").split(" ");

    expect(classes.filter((c) => /(?:nth|first|last|only)-child/.test(c))).toEqual([]);
    const lists = children.find((child) => child.props.className?.includes("xl:grid-cols-2"))!;
    const sections = (lists.props.children as ReactElement<{ "aria-labelledby": string }>[]).filter((child) => isValidElement(child) && child.type === "section");
    expect(sections.map((section) => section.props["aria-labelledby"])).toEqual(["admin-invites", "admin-announcements"]);
  });
});
