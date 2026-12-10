import { refresh, revalidateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { form, mocksOf, updated } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../service/settings", { spy: true });
vi.mock("../../service/words", { spy: true });

const settings = mocksOf(await import("../../service/settings"), "setDailyNew");
const words = mocksOf(await import("../../service/words"), "setWordKnown");
const { setDailyNewAction, setWordKnownAction } = await import("../actions");

beforeEach(() => {
  settings.setDailyNew.mockReset().mockResolvedValue(5);
  words.setWordKnown.mockReset().mockResolvedValue("marked");
});

describe("韓文學習的 Server Action：寫入後用 updateTag 讓對應的 tag 失效", () => {
  it.each([
    ["setDailyNewAction", ["korean:settings"], () => setDailyNewAction({}, form({ dailyNew: "5" }))],
    ["setWordKnownAction", ["korean:cards"], () => setWordKnownAction({}, form({ card: "w:62835", known: "true" }))],
  ] as const)("%s_%j", async (_name, tags, run) => {
    expect((await run()).error).toBeUndefined();

    expect(updated()).toEqual([...tags].sort());
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("setWordKnownAction 失敗時不讓快取失效", async () => {
    words.setWordKnown.mockRejectedValue(new Error("db"));

    expect((await setWordKnownAction({}, form({ card: "w:62835", known: "true" }))).error).toBeDefined();
    expect(updated()).toEqual([]);
  });
});
