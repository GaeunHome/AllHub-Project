import { Fragment, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_SESSION, requireOwner } from "@/dev/session-stub";
import { mocksOf, textOf } from "@/dev/test-helpers";
import type { ModuleInfo } from "../../module";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("../cached", () => ({ cachedUsers: vi.fn(), cachedInvites: vi.fn() }));
vi.mock("../service", () => ({ listLastSeen: vi.fn(), listLockedUsers: vi.fn(), listModuleDenials: vi.fn() }));
// 視窗關著時不算繪內容 換掉才看得到建立邀請的表單
vi.mock("../../ui/dialog", { spy: true });
vi.mock("../actions", () => ({ createInviteAction: vi.fn(), revokeInviteAction: vi.fn(), setUserDisabledAction: vi.fn(), deleteUserAction: vi.fn(), unlockUserAction: vi.fn(), setModuleAccessAction: vi.fn(), createResetLinkAction: vi.fn() }));
vi.mock("../../ui/more-menu", () => import("@/dev/more-menu-stub"));

const cached = mocksOf(await import("../cached"), "cachedUsers", "cachedInvites");
const service = mocksOf(await import("../service"), "listLastSeen", "listLockedUsers", "listModuleDenials");
const { AdminPage, AdminStats, InviteSection, LockedNotices, ModuleAccessSection, UserSection } = await import("../admin-page");
const { Dialog } = await import("../../ui/dialog");
const { menuOf } = await import("@/dev/more-menu-stub");

const DAY = 86_400_000;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs);
const MEMBER_ID = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
const DISABLED_ID = "3b4c5d6e-7f8a-4b9c-8d0e-1f2a3b4c5d6e";
const MODULES: ModuleInfo[] = [
  { id: "twitch", name: "Twitch", href: "/twitch", description: "追蹤主播", icon: "/icons/brands/twitch.svg" },
  { id: "savings", name: "理財", href: "/savings", description: "記帳", icon: "/icons/ui/wallet.svg" },
  { id: "weather", name: "天氣", href: "/", description: "只有首頁卡片", icon: "/icons/ui/cloud-sun.svg", homeOnly: true },
];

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

beforeEach(() => {
  requireOwner.mockReset();
  cached.cachedUsers.mockReset().mockResolvedValue([
    { id: TEST_SESSION.id, username: "alice", nickname: null, role: "owner", createdAt: new Date("2026-01-02T03:04:00Z"), disabledAt: null },
    { id: MEMBER_ID, username: "bob", nickname: "小明", role: "member", createdAt: new Date("2026-10-01T00:00:00Z"), disabledAt: null },
    { id: DISABLED_ID, username: "carol", nickname: null, role: "member", createdAt: new Date("2026-10-02T00:00:00Z"), disabledAt: new Date("2026-10-05T00:00:00Z") },
  ]);
  cached.cachedInvites.mockReset().mockResolvedValue([]);
  service.listLockedUsers.mockReset().mockResolvedValue([]);
  service.listLastSeen.mockReset().mockResolvedValue(new Map());
  service.listModuleDenials.mockReset().mockResolvedValue([]);
  vi.mocked(Dialog).mockImplementation(({ children }) => createElement(Fragment, null, children));
});

describe("管理頁：使用者", () => {
  it("先確認是站長才讀資料", async () => {
    requireOwner.mockRejectedValue(new Error("NEXT_REDIRECT:/"));

    await expect(UserSection()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(cached.cachedUsers).not.toHaveBeenCalled();
  });

  it("列出帳號、角色與建立時間；自己那一列沒有停用與刪除", async () => {
    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);
    const text = textOf(markup);

    expect(text).toContain("alice");
    expect(text).toContain("（你）");
    expect(text).toContain("站長");
    expect(text).toContain("成員");
    expect(text).toContain("2026/1/2 11:04");
    expect(markup).not.toContain(`value="${TEST_SESSION.id}"`);
  });

  it("其他人可以停用或刪除；已停用的標示出來並可以恢復", async () => {
    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);
    const text = textOf(markup);

    expect(markup).toContain(`value="${MEMBER_ID}"`);
    expect(markup).toContain(`value="${DISABLED_ID}"`);
    expect(text).toContain("已停用");
    expect(text).toContain("停用");
    expect(text).toContain("恢復");
    expect(text).toContain("刪除");
  });
});

describe("管理頁：重設密碼連結（成員忘記密碼時站長在這裡產生，不用到電腦上連正式資料庫）", () => {
  const rowOf = (markup: string, username: string) => markup.split("<li").find((row) => row.includes(username))!;

  it("其他人那一列的 ⋮ 有「產生重設密碼連結」，送出的是那個人的 id；自己與已停用的人那一列沒有", async () => {
    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);

    const bobMenu = menuOf(rowOf(markup, "bob"), "「bob」的選項");
    expect(textOf(bobMenu)).toContain("產生重設密碼連結");
    expect(rowOf(markup, "bob")).toMatch(new RegExp(`name="userId"[^>]*value="${MEMBER_ID}"|value="${MEMBER_ID}"[^>]*name="userId"`));
    expect(rowOf(markup, "alice")).not.toContain("重設密碼");
    expect(rowOf(markup, "carol")).not.toContain("重設密碼");
  });
});

describe("管理頁：最後上線（使用者要的：看每個成員多久沒來，方便清掉不用的帳號）", () => {
  const rowOf = (markup: string, username: string) => textOf(markup.split("<li").find((row) => row.includes(username))!);

  it("每個人寫出最後上線多久以前；每小時最多記一次，一小時內的寫成 1 小時內", async () => {
    service.listLastSeen.mockResolvedValue(
      new Map([
        [TEST_SESSION.id, at(-20 * 60_000)],
        [MEMBER_ID, at(-3 * DAY - 60_000)],
      ]),
    );

    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);

    expect(rowOf(markup, "alice")).toContain("最後上線 1 小時內");
    expect(rowOf(markup, "bob")).toContain("最後上線 3 天前");
  });

  it("還沒有紀錄的人寫出來，不是空白", async () => {
    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);

    expect(rowOf(markup, "carol")).toContain("還沒有上線紀錄");
  });

  it("最後上線每次直接讀，不走使用者清單的快取", async () => {
    await UserSection();

    expect(service.listLastSeen).toHaveBeenCalled();
  });
});

describe("管理頁：暱稱", () => {
  it("使用者清單同時顯示暱稱與帳號名稱；站長不能幫別人改暱稱", async () => {
    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);
    const bobRow = markup.split("<li").find((row) => row.includes("bob"))!;

    expect(textOf(bobRow)).toContain("小明");
    expect(markup).not.toMatch(/name="nickname"/);
  });
});

describe("管理頁：模組權限", () => {
  const html = async () => renderToStaticMarkup((await ModuleAccessSection({ modules: MODULES })) as ReactElement);
  /** 表格裡某個人某個模組的勾選框 */
  const checkbox = (markup: string, label: string) => markup.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))![0];

  it("成員打開管理頁_導回首頁，不讀資料", async () => {
    requireOwner.mockRejectedValue(new Error("NEXT_REDIRECT:/"));

    await expect(ModuleAccessSection({ modules: MODULES })).rejects.toThrow("NEXT_REDIRECT:/");
    expect(service.listModuleDenials).not.toHaveBeenCalled();
    expect(cached.cachedUsers).not.toHaveBeenCalled();
  });

  it("標題與表格都等確認是站長才出現：一開始的外框（成員也會先看到）沒有權限的文字", () => {
    requireOwner.mockReturnValue(new Promise(() => {}));
    cached.cachedInvites.mockReturnValue(new Promise(() => {}));

    expect(textOf(renderToStaticMarkup(AdminPage({ modules: MODULES }) as ReactElement))).not.toContain("權限");
  });

  it("列是帳號、欄是模組（含只有首頁卡片的天氣），暱稱與帳號名稱都看得到", async () => {
    const markup = await html();
    const text = textOf(markup, { spaced: true });

    expect(markup.match(/<th[^>]*scope="col"/g)).toHaveLength(MODULES.length + 1);
    expect(markup.match(/<th[^>]*scope="row"/g)).toHaveLength(3);
    for (const name of ["Twitch", "理財", "天氣", "alice", "bob", "小明", "carol"]) expect(text).toContain(name);
  });

  it("預設全部勾選；被關掉的模組沒有勾", async () => {
    service.listModuleDenials.mockResolvedValue([{ userId: MEMBER_ID, moduleId: "savings" }]);

    const markup = await html();

    expect(checkbox(markup, "小明：理財")).not.toContain("checked");
    expect(checkbox(markup, "小明：Twitch")).toContain("checked");
    expect(checkbox(markup, "carol：理財")).toContain("checked");
  });

  it("站長那一列勾選而且不能改；就算資料庫有紀錄也一樣", async () => {
    service.listModuleDenials.mockResolvedValue([{ userId: TEST_SESSION.id, moduleId: "savings" }]);

    const box = checkbox(await html(), "alice：理財");

    expect(box).toContain("checked");
    expect(box).toContain("disabled");
  });

  it("成員那一列可以改", async () => {
    expect(checkbox(await html(), "小明：理財")).not.toContain("disabled");
  });
});

describe("管理頁：登入鎖定", () => {
  it("被鎖定的帳號顯示「鎖定中，到 HH:mm」（台北時間）與「解除鎖定」；鎖定狀態每次直接讀，不走快取", async () => {
    service.listLockedUsers.mockResolvedValue([{ id: MEMBER_ID, lockedUntil: new Date("2026-10-08T07:45:00Z") }]);

    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);
    const text = textOf(markup);

    expect(service.listLockedUsers).toHaveBeenCalledWith(expect.any(Date));
    expect(text).toContain("鎖定中，到 15:45");
    expect(text.match(/解除鎖定/g)).toHaveLength(1);
    const bobRow = markup.split("<li").find((row) => row.includes("bob"))!;
    expect(bobRow).toContain("解除鎖定");
    expect(bobRow).toContain("鎖定中，到 15:45");
  });

  it("沒有被鎖定的帳號_沒有鎖定標示，也沒有解除鎖定", async () => {
    const text = textOf(renderToStaticMarkup((await UserSection()) as ReactElement));

    expect(text).not.toContain("鎖定中");
    expect(text).not.toContain("解除鎖定");
  });

  it("自己那一列不顯示鎖定標示與解除鎖定（站長被鎖時本來就進不了管理頁）", async () => {
    service.listLockedUsers.mockResolvedValue([{ id: TEST_SESSION.id, lockedUntil: new Date("2026-10-08T08:00:00Z") }]);

    const markup = renderToStaticMarkup((await UserSection()) as ReactElement);

    expect(textOf(markup)).not.toContain("鎖定中");
    expect(markup).not.toContain(`value="${TEST_SESSION.id}"`);
  });
});

describe("管理頁：邀請", () => {
  it("建立邀請的表單：期限 1／7／30 天、次數 1／5／10 次、備註", async () => {
    const markup = renderToStaticMarkup((await InviteSection({ modules: MODULES })) as ReactElement);

    for (const days of ["1", "7", "30"]) expect(markup).toMatch(new RegExp(`<input[^>]*name="days"[^>]*value="${days}"|<input[^>]*value="${days}"[^>]*name="days"`));
    for (const uses of ["1", "5", "10"]) expect(markup).toMatch(new RegExp(`<input[^>]*name="uses"[^>]*value="${uses}"|<input[^>]*value="${uses}"[^>]*name="uses"`));
    expect(markup).toMatch(/name="note"/);
  });

  it("建立邀請時每個功能都要選：一開始都沒勾，站長決定了才產生連結", async () => {
    const markup = renderToStaticMarkup((await InviteSection({ modules: MODULES })) as ReactElement);

    const boxes = [...markup.matchAll(/<input[^>]*type="checkbox"[^>]*name="modules"[^>]*>/g)].map((m) => m[0]);
    expect(boxes.length).toBe(MODULES.length);
    expect(boxes.filter((box) => box.includes("checked"))).toEqual([]);
  });

  it("邀請清單寫出開放了哪些功能：有限制的列出名稱，舊的邀請是全部功能", async () => {
    cached.cachedInvites.mockResolvedValue([invite({ id: 21, deniedModules: ["twitch"] }), invite({ id: 22 })]);

    const text = textOf(renderToStaticMarkup((await InviteSection({ modules: MODULES })) as ReactElement));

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

    const markup = renderToStaticMarkup((await InviteSection({ modules: MODULES })) as ReactElement);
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

    expect(renderToStaticMarkup((await InviteSection({ modules: MODULES })) as ReactElement)).not.toContain("已失效");
  });
});

describe("管理頁的橫幅與提示列", () => {
  it("數字與鎖定提示都先確認是站長才讀：成員打開這一頁時導回首頁", async () => {
    requireOwner.mockRejectedValue(new Error("NEXT_REDIRECT:/"));

    await expect(AdminStats()).rejects.toThrow("NEXT_REDIRECT:/");
    await expect(LockedNotices()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(cached.cachedUsers).not.toHaveBeenCalled();
    expect(service.listLockedUsers).not.toHaveBeenCalled();
  });

  it("沒有人被鎖定時提示列不出現；有人被鎖定時寫出名字與到幾點（台北時間）", async () => {
    expect(await LockedNotices()).toBeNull();

    service.listLockedUsers.mockResolvedValue([{ id: MEMBER_ID, lockedUntil: new Date("2026-11-04T02:30:00Z") }]);

    expect(textOf(renderToStaticMarkup((await LockedNotices()) as ReactElement))).toContain("小明鎖定中，到 10:30");
  });
});

describe("管理頁的外框", () => {
  it("寬螢幕：左邊使用者與模組權限、右邊邀請連結，兩欄等寬，橫幅撐滿；排欄不靠第幾個子元素", () => {
    const page = AdminPage({ modules: MODULES }) as ReactElement<{ className: string; children: ReactNode[] }>;
    const classes = page.props.className.split(" ");

    expect(classes).toEqual(expect.arrayContaining(["xl:grid", "xl:grid-cols-2", "xl:items-start"]));
    expect(classes.filter((c) => /(?:nth|first|last|only)-child/.test(c))).toEqual([]);
    const banner = page.props.children[0] as ReactElement<{ className: string }>;
    expect(banner.props.className).toContain("xl:col-span-2");
    const invites = page.props.children.filter((child) => isValidElement<{ "aria-labelledby"?: string }>(child) && child.type === "section");
    expect(invites.map((section) => (section as ReactElement<{ "aria-labelledby": string }>).props["aria-labelledby"])).toEqual(["admin-invites"]);
});
});
