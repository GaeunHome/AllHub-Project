import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, canUseModule, currentSession } from "@/dev/session-stub";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { VOCAB_ORDER } from "../../../lib/vocab-index";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));

const { POST } = await import("../sync");

const getDb = setupTestDb();
const ORIGIN = "https://hub.example.com";
const CARD = VOCAB_ORDER[0];

const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/korean/sync`, { method: "POST", headers: { host: "hub.example.com", origin: ORIGIN, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const justNow = () => new Date(Date.now() - 60_000).toISOString();
// web 層的測試只能 import data 的型別 所以直接查
const cardsOf = async (userId: string) => (await getDb().execute<{ card_id: string }>(sql`select card_id from korean_cards where user_id = ${userId}`)).rows.map((row) => row.card_id);
const lessonsOf = async (userId: string) => (await getDb().execute<{ item_id: string }>(sql`select item_id from korean_progress where user_id = ${userId}`)).rows.map((row) => row.item_id);
const LESSON = "lesson:rule-liaison";

beforeEach(async () => {
  currentSession.mockReset().mockResolvedValue(TEST_SESSION);
  canUseModule.mockReset().mockResolvedValue(true);
  await insertTestUsers(getDb());
});

describe("POST /api/korean/sync", () => {
  it("作答記在登入者身上，回應寫出收了幾題、沒收幾題", async () => {
    const response = await POST(request({ answers: [{ card: CARD, rating: 3, at: justNow() }, { card: "w:999999999999", rating: 3, at: justNow() }] }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ saved: 1, skipped: 0, rejected: 1 });
    expect(await cardsOf(TEST_SESSION.id)).toEqual([CARD]);
    expect(await cardsOf(OTHER_SESSION.id)).toEqual([]);
  });

  it("body 夾帶 userId 被 400 擋下：使用者 id 一律來自 session", async () => {
    const response = await POST(request({ userId: OTHER_SESSION.id, answers: [{ card: CARD, rating: 3, at: justNow() }] }));

    expect(response.status).toBe(400);
    expect(await cardsOf(OTHER_SESSION.id)).toEqual([]);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("每一題也不收多的欄位、評分只收 1 到 4", async () => {
    expect((await POST(request({ answers: [{ card: CARD, rating: 3, at: justNow(), userId: OTHER_SESSION.id }] }))).status).toBe(400);
    expect((await POST(request({ answers: [{ card: CARD, rating: 5, at: justNow() }] }))).status).toBe(400);
  });

  it("一次超過 500 題回 400", async () => {
    const answers = Array.from({ length: 501 }, () => ({ card: CARD, rating: 3, at: justNow() }));

    expect((await POST(request({ answers }))).status).toBe(400);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("課的分數記在登入者身上；只送課的分數也可以", async () => {
    const response = await POST(request({ progress: [{ item: LESSON, score: 90, at: justNow() }, { item: "lesson:rule-unknown", score: 90, at: justNow() }] }));

    expect(response.status).toBe(200);
    expect((await response.json()).progress).toEqual({ saved: 1, skipped: 0, rejected: 1 });
    expect(await lessonsOf(TEST_SESSION.id)).toEqual([LESSON]);
    expect(await lessonsOf(OTHER_SESSION.id)).toEqual([]);
  });

  it("分數只收 0 到 100 的整數、不收多的欄位；一次超過 100 筆回 400", async () => {
    for (const entry of [{ item: LESSON, score: 101, at: justNow() }, { item: LESSON, score: 85.5, at: justNow() }, { item: LESSON, score: 90, at: justNow(), userId: OTHER_SESSION.id }]) {
      expect((await POST(request({ progress: [entry] }))).status).toBe(400);
    }
    const progress = Array.from({ length: 101 }, () => ({ item: LESSON, score: 90, at: justNow() }));
    expect((await POST(request({ progress }))).status).toBe(400);
    expect(await lessonsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("沒登入回 401", async () => {
    currentSession.mockResolvedValue(null);

    expect((await POST(request({ answers: [{ card: CARD, rating: 3, at: justNow() }] }))).status).toBe(401);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("韓文學習被關掉的人回 403", async () => {
    canUseModule.mockResolvedValue(false);

    expect((await POST(request({ answers: [{ card: CARD, rating: 3, at: justNow() }] }))).status).toBe(403);
    expect(canUseModule).toHaveBeenCalledWith(TEST_SESSION, "korean");
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("別的網站送來的回 403、不是 JSON 回 415", async () => {
    const body = { answers: [{ card: CARD, rating: 3, at: justNow() }] };

    expect((await POST(request(body, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(request(body, { "content-type": "text/plain" }))).status).toBe(415);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });
});
