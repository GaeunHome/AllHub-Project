import { refresh, revalidateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { form, mocksOf, updated } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../../service/settings", { spy: true });

const settings = mocksOf(await import("../../service/settings"), "setDailyNew");
const { setDailyNewAction } = await import("../actions");

beforeEach(() => {
  settings.setDailyNew.mockReset().mockResolvedValue(5);
});

describe("韓文學習的 Server Action：寫入後用 updateTag 讓對應的 tag 失效", () => {
  it.each([["setDailyNewAction", ["korean:settings"], () => setDailyNewAction({}, form({ dailyNew: "5" }))]] as const)("%s_%j", async (_name, tags, run) => {
    expect((await run()).error).toBeUndefined();

    expect(updated()).toEqual([...tags].sort());
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
