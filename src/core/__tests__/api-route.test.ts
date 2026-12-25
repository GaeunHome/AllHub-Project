import { makeUntrackedHangingPromise } from "next/dist/server/dynamic-rendering-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_SESSION, currentSession } from "@/dev/session-stub";
import { captureErrorLog, loggedText } from "@/dev/test-helpers";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("../auth", () => import("@/dev/session-stub"));

const { withSession } = await import("../api-route");

const GUARD = { scope: "[test]", failure: "讀不到" };
const ok = async () => Response.json({ ok: true });

beforeEach(() => {
  currentSession.mockReset().mockResolvedValue(TEST_SESSION);
});

describe("withSession", () => {
  it("build 時讀 cookie 被 Next 中止 交還給 Next 不記成 API 失敗", async () => {
    const log = captureErrorLog();
    const controller = new AbortController();
    currentSession.mockReturnValue(makeUntrackedHangingPromise(controller.signal, "/api/test", "cookies()"));

    const response = withSession(GUARD, ok);
    controller.abort();

    await expect(response).rejects.toMatchObject({ digest: "HANGING_PROMISE_REJECTION" });
    expect(log).not.toHaveBeenCalled();
  });

  it("程式自己的錯誤照樣接住 回 500 log 不帶錯誤訊息", async () => {
    const log = captureErrorLog();
    currentSession.mockRejectedValue(new Error("password=secret"));

    const response = await withSession(GUARD, ok);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "讀不到" });
    expect(loggedText(log)).toContain("API 失敗");
    expect(loggedText(log)).not.toContain("password=secret");
  });
});
