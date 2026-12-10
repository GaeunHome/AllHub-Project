import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, canUseModule, currentSession } from "@/dev/session-stub";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));

const { POST } = await import("../cards");

const getDb = setupTestDb();
const ORIGIN = "https://hub.example.com";
// 날씨 天氣 與 학교 學校 的詞條編號
const WEATHER = "w:60630";
const SCHOOL = "w:73276";

const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/korean/cards`, { method: "POST", headers: { host: "hub.example.com", origin: ORIGIN, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const add = async (card: string) => {
  const response = await POST(request({ card }));
  return { status: response.status, body: (await response.json()) as { status?: string; error?: string } };
};

type CardRow = { card_id: string; state: number; reps: number; known: boolean; interval_days: number; due_at: string; updated_at: string };
// web 層的測試只能 import data 的型別 所以直接查
const cardsOf = async (userId: string) =>
  (await getDb().execute<CardRow>(sql`select card_id, state, reps, known, interval_days, due_at, updated_at from korean_cards where user_id = ${userId} order by card_id`)).rows;
const insertCard = (userId: string, card: string, { known = false } = {}) =>
  getDb().execute(
    sql`insert into korean_cards (user_id, card_id, state, interval_days, reps, due_at, last_reviewed_at, known, updated_at) values (${userId}, ${card}, 1, 12, 5, '2026-12-20T00:00:00Z', '2026-12-08T00:00:00Z', ${known}, '2026-12-08T00:00:00Z')`,
  );
const daysOf = async (userId: string) => (await getDb().execute(sql`select * from korean_days where user_id = ${userId}`)).rows;

beforeEach(async () => {
  currentSession.mockReset().mockResolvedValue(TEST_SESSION);
  canUseModule.mockReset().mockResolvedValue(true);
  await insertTestUsers(getDb());
});

describe("POST /api/korean/cards：查單字加進單字複習", () => {
  it("加進登入者自己的複習：學習中的新卡、現在就到期；不算今天的新單字", async () => {
    const before = Date.now();

    expect(await add(WEATHER)).toEqual({ status: 200, body: { status: "added" } });

    const [card] = await cardsOf(TEST_SESSION.id);
    expect(card).toMatchObject({ card_id: WEATHER, state: 0, reps: 0, known: false, interval_days: 0 });
    expect(new Date(card.due_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(new Date(card.due_at).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    expect(await cardsOf(OTHER_SESSION.id)).toEqual([]);
    expect(await daysOf(TEST_SESSION.id)).toEqual([]);
  });

  it("再加一次：什麼都不改，回「已經在複習裡」", async () => {
    await insertCard(TEST_SESSION.id, WEATHER);
    const before = await cardsOf(TEST_SESSION.id);

    expect(await add(WEATHER)).toEqual({ status: 200, body: { status: "exists" } });
    expect(await cardsOf(TEST_SESSION.id)).toEqual(before);
  });

  it("標了已經會了的卡：也回「已經在複習裡」，不改成要複習", async () => {
    await insertCard(TEST_SESSION.id, WEATHER, { known: true });
    const before = await cardsOf(TEST_SESSION.id);

    expect(await add(WEATHER)).toEqual({ status: 200, body: { status: "exists" } });
    expect(await cardsOf(TEST_SESSION.id)).toEqual(before);
  });

  it("別人已經有這張卡：照樣加進自己的，別人的那一列不動", async () => {
    await insertCard(OTHER_SESSION.id, SCHOOL);
    const theirs = await cardsOf(OTHER_SESSION.id);

    expect(await add(SCHOOL)).toEqual({ status: 200, body: { status: "added" } });
    expect((await cardsOf(TEST_SESSION.id)).map((card) => card.card_id)).toEqual([SCHOOL]);
    expect(await cardsOf(OTHER_SESSION.id)).toEqual(theirs);
  });

  it("只收詞庫裡的單字 id：不認得的、文法卡與亂寫的回 400，什麼都沒寫入", async () => {
    for (const card of ["w:999999999", "g:grammar-ida", "60630", "w:60630 ", "lesson:rule-liaison"]) {
      expect((await add(card)).status, card).toBe(400);
    }
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("body 夾帶 userId 或多的欄位回 400：使用者 id 一律來自 session", async () => {
    expect((await POST(request({ card: WEATHER, userId: OTHER_SESSION.id }))).status).toBe(400);
    expect((await POST(request({ card: WEATHER, state: 1 }))).status).toBe(400);
    expect(await cardsOf(OTHER_SESSION.id)).toEqual([]);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("沒登入回 401，什麼都沒寫入", async () => {
    currentSession.mockResolvedValue(null);

    expect((await add(WEATHER)).status).toBe(401);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("韓文學習被關掉的人回 403，什麼都沒寫入", async () => {
    canUseModule.mockResolvedValue(false);

    expect((await add(WEATHER)).status).toBe(403);
    expect(canUseModule).toHaveBeenCalledWith(TEST_SESSION, "korean");
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });

  it("別的網站送來的回 403、不是 JSON 回 415", async () => {
    expect((await POST(request({ card: WEATHER }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await POST(request({ card: WEATHER }, { "content-type": "text/plain" }))).status).toBe(415);
    expect(await cardsOf(TEST_SESSION.id)).toEqual([]);
  });
});
