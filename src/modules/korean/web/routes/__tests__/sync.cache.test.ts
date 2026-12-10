import { updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expiredTags, mocksOf } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../../service/sync", { spy: true });

const service = mocksOf(await import("../../../service/sync"), "syncStudy");
const { POST } = await import("../sync");

const request = () =>
  new Request("https://hub.example.com/api/korean/sync", {
    method: "POST",
    headers: { host: "hub.example.com", origin: "https://hub.example.com", "content-type": "application/json" },
    body: JSON.stringify({ answers: [{ card: "w:1", rating: 3, at: new Date().toISOString() }] }),
  });

const result = (saved: number, lessons = 0, scheduled = 0) => ({ saved, skipped: 0, rejected: 0, cards: [], progress: { saved: lessons, skipped: 0, rejected: 0 }, scheduled, serverTime: new Date().toISOString() });

beforeEach(() => {
  service.syncStudy.mockReset();
});

describe("作答同步的 Route Handler：用 expireTags 讓對應的 tag 失效", () => {
  it("有寫入：卡片、每天的量與設定（連續天數）", async () => {
    service.syncStudy.mockResolvedValue(result(2));

    expect((await POST(request())).status).toBe(200);

    expect(expiredTags()).toEqual(["korean:cards", "korean:days", "korean:settings"]);
    expect(vi.mocked(updateTag)).not.toHaveBeenCalled();
  });

  it("只有課的分數或跟讀的自評：進度、每天的量與設定（連續天數）", async () => {
    service.syncStudy.mockResolvedValue(result(0, 1));

    await POST(request());

    expect(expiredTags()).toEqual(["korean:days", "korean:progress", "korean:settings"]);
  });

  it("文法課第一次及格排進文法複習：課的進度之外，卡片也失效", async () => {
    service.syncStudy.mockResolvedValue(result(0, 1, 1));

    await POST(request());

    expect(expiredTags()).toEqual(["korean:cards", "korean:days", "korean:progress", "korean:settings"]);
  });

  it("都是重送或丟掉的：不失效", async () => {
    service.syncStudy.mockResolvedValue(result(0));

    await POST(request());

    expect(expiredTags()).toEqual([]);
  });
});
