import { updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expiredTags, mocksOf } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../../service/lookup", { spy: true });

const service = mocksOf(await import("../../../service/lookup"), "addReviewCard", "lookupWord");
const { POST } = await import("../cards");
const { GET } = await import("../lookup");

const request = () =>
  new Request("https://hub.example.com/api/korean/cards", {
    method: "POST",
    headers: { host: "hub.example.com", origin: "https://hub.example.com", "content-type": "application/json" },
    body: JSON.stringify({ card: "w:60630" }),
  });

beforeEach(() => {
  service.addReviewCard.mockReset();
  service.lookupWord.mockReset();
});

describe("查單字的 Route Handler：用 expireTags 讓對應的 tag 失效", () => {
  it("加進了單字複習：卡片失效（複習頁、學習首頁與首頁卡片的到期張數）", async () => {
    service.addReviewCard.mockResolvedValue("added");

    expect((await POST(request())).status).toBe(200);

    expect(expiredTags()).toEqual(["korean:cards"]);
    expect(vi.mocked(updateTag)).not.toHaveBeenCalled();
  });

  it("已經在複習裡：沒有寫入，不失效", async () => {
    service.addReviewCard.mockResolvedValue("exists");

    await POST(request());

    expect(expiredTags()).toEqual([]);
  });

  it("查詢只讀詞庫與自己的卡：不失效", async () => {
    service.lookupWord.mockResolvedValue({ word: "날씨", entries: [] });

    expect((await GET(new Request("https://hub.example.com/api/korean/lookup?q=날씨"))).status).toBe(200);

    expect(expiredTags()).toEqual([]);
  });
});
