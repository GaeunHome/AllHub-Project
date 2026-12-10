import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, requireModule, requireSession } from "@/dev/session-stub";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { form, updated } from "@/dev/test-helpers";
import { VOCAB_ORDER } from "../../lib/vocab-index";
import { listWordCards } from "../../service/words";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));

const { setWordKnownAction } = await import("../actions");

const getDb = setupTestDb();
const [WORD] = VOCAB_ORDER;

let alice: string;
let bob: string;

/** 兩個人各自有哪些單字卡 */
const owners = async () => {
  const rows = await Promise.all([alice, bob].map(async (userId) => (await listWordCards(userId)).map((card) => ({ userId, card: card.card, known: card.known }))));
  return rows.flat();
};

beforeEach(async () => {
  [alice, bob] = await insertTestUsers(getDb());
  requireSession.mockReset().mockResolvedValue(TEST_SESSION);
  requireModule.mockClear();
});

describe("標「已經會了」的 Server Action", () => {
  it("先檢查能不能用韓文學習：沒權限時往外丟出導向，什麼都不寫，快取不失效", async () => {
    requireModule.mockRejectedValueOnce(new Error("NEXT_REDIRECT:/"));

    await expect(setWordKnownAction({}, form({ card: WORD, known: "true" }))).rejects.toThrow("NEXT_REDIRECT");

    expect(requireModule).toHaveBeenCalledWith("korean");
    expect(await owners()).toEqual([]);
    expect(updated()).toEqual([]);
  });

  it("寫給登入者：表單夾帶別人的 userId 也不理（IDOR）", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    const result = await setWordKnownAction({}, form({ card: WORD, known: "true", userId: alice, user_id: alice }));

    expect(result.error).toBeUndefined();
    expect(await owners()).toEqual([{ userId: bob, card: WORD, known: true }]);
  });

  it("取消也只動登入者自己的列：bob 取消時 alice 標的照舊", async () => {
    await setWordKnownAction({}, form({ card: WORD, known: "true" }));
    requireSession.mockResolvedValue(OTHER_SESSION);

    expect((await setWordKnownAction({}, form({ card: WORD, known: "false" }))).error).toBeUndefined();

    expect(await owners()).toEqual([{ userId: alice, card: WORD, known: true }]);
  });

  it("不認得的單字或 known 不是 true／false：原因原樣顯示，什麼都不寫，快取不失效", async () => {
    expect(await setWordKnownAction({}, form({ card: "w:1", known: "true" }))).toEqual({ error: "找不到這個單字，請重新整理頁面" });
    expect(await setWordKnownAction({}, form({ card: WORD, known: "yes" }))).toEqual({ error: "資料不正確，請重新整理頁面再試一次" });
    expect(await setWordKnownAction({}, form({ card: WORD }))).toEqual({ error: "資料不正確，請重新整理頁面再試一次" });

    expect(await owners()).toEqual([]);
    expect(updated()).toEqual([]);
  });
});
