import { describe, expect, it } from "vitest";
import { brokenStorage, fakeStorage } from "@/dev/fake-storage";
import { answerItemId, pauseClock, startClock, typeItemId } from "../../lib/topik-rules";
import { progressBatch, type PendingProgress } from "../pending-answers";
import { mockSessionKey, readMockSession, sameExam, writeMockSession, type MockSession } from "../topik-session";

// 模擬考的作答先存在這台裝置 交卷時每題一筆整批送出 一份不能拆成兩次送

const T0 = Date.parse("2026-12-04T10:00:00Z");
const AT = "2026-12-04T10:20:00.000Z";

const session = (overrides: Partial<MockSession> = {}): MockSession => ({
  paper: "demo-01",
  title: "示範卷",
  href: "/korean/topik/mock/demo-01",
  seed: null,
  questions: ["listen-place-001", "read-topic-001"],
  chosen: { "listen-place-001": 2 },
  flags: ["read-topic-001"],
  heard: ["listen-place-001"],
  current: 1,
  clock: pauseClock(startClock(20 * 60_000, T0), T0 + 5 * 60_000),
  ...overrides,
});

describe("還沒交卷的模擬考存在這台裝置", () => {
  it("存了再讀回來一樣，key 帶使用者 id，換人登入讀不到", () => {
    const store = { ...fakeStorage(), removeItem: () => {} };

    writeMockSession("alice", session(), store);

    expect(readMockSession("alice", store)).toEqual(session());
    expect(store.data.has(mockSessionKey("alice"))).toBe(true);
    expect(readMockSession("bob", store)).toBeNull();
  });

  it("壞掉的內容、選項超出 1–4、網址不是模擬考的頁面都當作沒有", () => {
    const stored = (value: unknown) => readMockSession("alice", { ...fakeStorage({ [mockSessionKey("alice")]: JSON.stringify(value) }), removeItem: () => {} });

    expect(readMockSession("alice", { ...fakeStorage({ [mockSessionKey("alice")]: "{" }), removeItem: () => {} })).toBeNull();
    expect(stored({ ...session(), chosen: { "listen-place-001": 5 } })).toBeNull();
    expect(stored({ ...session(), href: "https://evil.example.com/" })).toBeNull();
  });

  it("瀏覽器不給存時不丟錯", () => {
    expect(() => writeMockSession("alice", session(), { ...brokenStorage, removeItem: () => {} })).not.toThrow();
    expect(readMockSession("alice", { ...brokenStorage, removeItem: () => {} })).toBeNull();
  });

  it("同一份卷子、同樣的題目才接著考；題庫更新後抽到的題目不一樣就重新開始", () => {
    expect(sameExam(session(), "demo-01", ["listen-place-001", "read-topic-001"])).toBe(true);
    expect(sameExam(session(), "demo-01", ["listen-place-002", "read-topic-001"])).toBe(false);
    expect(sameExam(session(), "mini", ["listen-place-001", "read-topic-001"])).toBe(false);
  });
});

describe("整批送出時一份模擬考不拆開（伺服器要整份才算得出分數）", () => {
  const mock = (paper: string, count: number, at = AT): PendingProgress[] => Array.from({ length: count }, (_, i) => ({ item: answerItemId(paper, `listen-place-${String(i + 1).padStart(3, "0")}`), score: 1, at }));
  const lesson: PendingProgress = { item: "lesson:rule-liaison", score: 90, at: AT };
  const practice: PendingProgress = { item: typeItemId("read-blank"), score: 50, at: AT };

  it("課的分數 50 筆加一份 70 題的模擬考超過 100 筆：先送 50 筆，模擬考下一次整份送", () => {
    const pending = [...Array(50).fill(lesson), ...mock("full-01", 70)];

    expect(progressBatch(pending, 100)).toHaveLength(50);
    expect(progressBatch(pending.slice(50), 100)).toHaveLength(70);
  });

  it("兩份模擬考各 70 題：一次只送一份", () => {
    const pending = [...mock("full-01", 70, "2026-12-04T10:20:00.000Z"), ...mock("full-02", 70, "2026-12-04T10:21:00.000Z")];

    expect(progressBatch(pending, 100).map((entry) => entry.item.split(":")[1])).toEqual(Array(70).fill("full-01"));
  });

  it("同一個時間交的兩份卷子也分得開；題型練習與課照順序一筆一筆算", () => {
    const pending = [practice, ...mock("demo-01", 16), ...mock("mini", 20), lesson];

    expect(progressBatch(pending, 17)).toHaveLength(17);
    expect(progressBatch(pending, 36)).toHaveLength(17);
    expect(progressBatch(pending, 38)).toHaveLength(38);
  });
});
