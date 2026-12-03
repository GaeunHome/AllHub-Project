import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => import("@/dev/navigation-stub"));
// 測試沒有瀏覽器 effect 不會跑 換成算繪時直接執行 才看得到它要不要改網址
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), useEffect: (effect: () => void) => void effect() }));

const { router } = await import("@/dev/navigation-stub");
const { UserTable } = await import("../user-table");

const BOB = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
const DELETED = "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f";
const ROWS = [
  { id: BOB, username: "bob", nickname: null, name: "bob", avatar: null, role: "member" as const, roleLabel: "成員", disabled: false, locked: false, self: false, access: { allowed: 8, total: 8 }, lastSeen: "1 小時內" },
];
const render = (selectedParam: string | null) => renderToStaticMarkup(createElement(UserTable, { rows: ROWS, selectedParam }));

beforeEach(() => {
  router.replace.mockReset();
  router.push.mockReset();
});

describe("使用者表格：網址上選的人", () => {
  it("已經不在清單裡（剛在面板刪掉）_網址拿掉 user 回到 /admin，不新增上一頁的紀錄也不捲動", () => {
    render(DELETED);

    expect(router.replace).toHaveBeenCalledWith("/admin", { scroll: false });
    expect(router.push).not.toHaveBeenCalled();
  });

  it("選的人還在_不改網址，那一列標成目前選的", () => {
    const markup = render(BOB);

    expect(router.replace).not.toHaveBeenCalled();
    expect(markup).toMatch(new RegExp(`data-user-link="${BOB}"[^>]*aria-current="true"|aria-current="true"[^>]*data-user-link="${BOB}"`));
  });

  it("沒選人_不改網址", () => {
    render(null);

    expect(router.replace).not.toHaveBeenCalled();
  });
});
