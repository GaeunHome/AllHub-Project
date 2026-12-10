import { describe, expect, it, vi } from "vitest";
import { readLive } from "../use-live-reading";

describe("追蹤中的路線每分鐘讀一次即時資料", () => {
  // 在別的分頁登出後 proxy 把 API 轉到登入頁 fetch 跟著轉址拿到 200 的 HTML
  it("登出後拿到登入頁的 HTML：當成沒讀到，不丟錯", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<!doctype html><title>登入</title>", { status: 200, headers: { "content-type": "text/html" } })));

    await expect(readLive(7)).resolves.toBeNull();
  });

  it("連不上或伺服器出錯：當成沒讀到", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(readLive(7)).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "x" }, { status: 500 })));
    await expect(readLive(7)).resolves.toBeNull();
  });

  it("讀得到時交給畫面校正倒數", async () => {
    const reading = { kind: "delays", delays: { "103": 3 } };
    const fetch = vi.fn(async () => Response.json(reading));
    vi.stubGlobal("fetch", fetch);

    await expect(readLive(7)).resolves.toEqual(reading);
    expect(fetch).toHaveBeenCalledWith("/api/transit/live?route=7");
  });
});
