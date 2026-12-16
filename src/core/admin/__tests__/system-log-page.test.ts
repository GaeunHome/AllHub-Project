import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_SESSION, requireOwner } from "@/dev/session-stub";
import { mocksOf, textOf } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../logs/store", () => ({ listLogs: vi.fn() }));

const store = mocksOf(await import("../../logs/store"), "listLogs");
const { SystemLogSection } = await import("../system-log-page");

const MODULES = [{ id: "zzz", name: "絕區零", href: "/zzz", description: "", icon: "/icons/ui/gamepad-2.svg" }] as const;
const ROW = {
  id: 1,
  level: "error" as const,
  scope: "zzz",
  message: "讀取即時便箋失敗 12 retcode -100",
  count: 3,
  firstAt: new Date("2026-12-16T01:05:00Z"),
  lastAt: new Date("2026-12-16T01:40:00Z"),
  mergeKey: "k",
};
const render = async (params: Record<string, string> = {}) => renderToStaticMarkup((await SystemLogSection({ modules: [...MODULES], searchParams: Promise.resolve(params) })) as ReactElement);

beforeEach(() => {
  requireOwner.mockReset().mockResolvedValue(TEST_SESSION);
  store.listLogs.mockReset().mockResolvedValue([ROW, { ...ROW, id: 2, level: "warn", scope: "push", message: "推播訂閱少了欄位", count: 1 }]);
});

describe("錯誤與警告紀錄頁（只有站長）", () => {
  it("成員打開這一頁：導回首頁，紀錄一筆都不讀", async () => {
    requireOwner.mockRejectedValue(new Error("NEXT_REDIRECT:/"));

    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(store.listLogs).not.toHaveBeenCalled();
  });

  it("每一列寫最後一次的時間（台北）、模組的中文名稱（core 的部分也是）、錯誤或警告、訊息與次數", async () => {
    const text = textOf(await render());

    for (const shown of ["2026/12/16 09:40", "絕區零", "錯誤", "讀取即時便箋失敗 12 retcode -100", "3 次", "手機通知", "警告", "推播訂閱少了欄位"]) expect(text).toContain(shown);
  });

  it("依模組與等級篩選；網址裡認不得的條件當成沒有篩選", async () => {
    await render({ scope: "zzz", level: "warn" });
    await render({ scope: "Robert'); drop table", level: "fatal" });

    expect(store.listLogs.mock.calls.map(([query]) => query)).toEqual([{ scope: "zzz", level: "warn" }, {}]);
  });

  it("沒有紀錄時寫沒有，不畫空的表格", async () => {
    store.listLogs.mockResolvedValue([]);

    const markup = await render();

    expect(textOf(markup)).toContain("最近 3 天沒有錯誤與警告");
    expect(markup).not.toContain("<table");
  });
});
