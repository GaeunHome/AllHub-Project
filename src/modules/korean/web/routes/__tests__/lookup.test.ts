import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, canUseModule, currentSession } from "@/dev/session-stub";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));

const { GET } = await import("../lookup");

const getDb = setupTestDb();
// 날씨 是天氣 韓國語基礎辭典的詞條編號 60630
const WEATHER = "w:60630";

const lookup = (q: string) => GET(new Request(`https://hub.example.com/api/korean/lookup?q=${encodeURIComponent(q)}`));
const entriesOf = async (response: Response) => ((await response.json()) as { entries: { id: string; ko: string; zh: string; inReview: boolean }[] }).entries;
// web 層的測試只能 import data 的型別 所以直接寫
const addCard = (userId: string, card: string) =>
  getDb().execute(sql`insert into korean_cards (user_id, card_id, state, due_at, last_reviewed_at) values (${userId}, ${card}, 1, now(), now())`);

beforeEach(async () => {
  currentSession.mockReset().mockResolvedValue(TEST_SESSION);
  canUseModule.mockReset().mockResolvedValue(true);
  await insertTestUsers(getDb());
});

describe("GET /api/korean/lookup", () => {
  it("詞庫裡有的詞：回原形、中文意思、發音、詞性、等級與例句", async () => {
    const response = await lookup("날씨가");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const [entry] = await entriesOf(response);
    expect(entry).toMatchObject({ id: WEATHER, ko: "날씨", zh: expect.stringContaining("天氣"), pos: "名詞", level: "初級 A", inReview: false });
    expect(entry).toHaveProperty("pron");
    expect(entry).toHaveProperty("example");
  });

  it("詞庫裡沒有的詞回空的清單", async () => {
    const response = await lookup("유튜브");

    expect(response.status).toBe(200);
    expect(await entriesOf(response)).toEqual([]);
  });

  it("已經在自己的複習裡的詞標出來；別人的卡不算", async () => {
    await addCard(OTHER_SESSION.id, WEATHER);
    expect((await entriesOf(await lookup("날씨"))).map((entry) => entry.inReview)).toEqual([false]);

    await addCard(TEST_SESSION.id, WEATHER);
    expect((await entriesOf(await lookup("날씨"))).map((entry) => entry.inReview)).toEqual([true]);
  });

  it("沒帶要查的詞或太長回 400", async () => {
    expect((await GET(new Request("https://hub.example.com/api/korean/lookup"))).status).toBe(400);
    expect((await lookup("가".repeat(41))).status).toBe(400);
  });

  it("沒登入回 401", async () => {
    currentSession.mockResolvedValue(null);

    expect((await lookup("날씨")).status).toBe(401);
  });

  it("韓文學習被關掉的人回 403", async () => {
    canUseModule.mockResolvedValue(false);

    expect((await lookup("날씨")).status).toBe(403);
    expect(canUseModule).toHaveBeenCalledWith(TEST_SESSION, "korean");
  });
});
