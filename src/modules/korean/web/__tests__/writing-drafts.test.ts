import { describe, expect, it } from "vitest";
import { brokenStorage, fakeStorage } from "@/dev/fake-storage";
import { clearDraft, draftsKey, latestDraft, parseDrafts, parseWritingMock, rawDrafts, saveDraft, writeWritingMock, writingMockKey, type WritingMockSession } from "../writing-drafts";

// 寫的文章只存在這台裝置 站長的決定 key 帶使用者 id
const storeOf = () => {
  const store = fakeStorage();
  return { ...store, removeItem: (key: string) => void store.data.delete(key) };
};
const text = (value: string, savedAt = 1) => ({ kind: "text" as const, text: value, savedAt });
const draftsOf = (userId: string, store: ReturnType<typeof storeOf>) => parseDrafts(rawDrafts(userId, store));

describe("寫作的草稿存在這台裝置", () => {
  it("存在帶使用者 id 的 key，換人登入看不到別人寫的", () => {
    const store = storeOf();
    saveDraft("alice", "w53-001", text("인주시의"), store);

    expect([...store.data.keys()]).toEqual([draftsKey("alice")]);
    expect(draftsOf("alice", store)).toEqual({ "w53-001": text("인주시의") });
    expect(draftsOf("bob", store)).toEqual({});
  });

  it("一題一份，同一題再存蓋過去；沒寫字的不留", () => {
    const store = storeOf();
    saveDraft("alice", "w53-001", text("인주시의"), store);
    saveDraft("alice", "w53-001", text("인주시의 공공", 2), store);
    saveDraft("alice", "w51-001", { kind: "blanks", blanks: { "㉠": " ", "㉡": "" }, savedAt: 3 }, store);

    expect(draftsOf("alice", store)).toEqual({ "w53-001": text("인주시의 공공", 2) });
  });

  it("交卷後清掉那一題，全部清掉時整個 key 拿掉", () => {
    const store = storeOf();
    saveDraft("alice", "w53-001", text("인주시의"), store);
    clearDraft("alice", "w53-001", store);

    expect(store.data.size).toBe(0);
  });

  it("首頁的「沒寫完的」是最後改的那一題", () => {
    expect(latestDraft({ "w53-001": text("가", 5), "w54-002": text("나", 9), "w51-003": text("다", 7) })?.prompt).toBe("w54-002");
    expect(latestDraft({})).toBeNull();
  });

  it("存的東西壞掉或不是草稿的形狀時當成沒有", () => {
    expect(parseDrafts("{")).toEqual({});
    expect(parseDrafts(JSON.stringify({ "w53-001": { kind: "text", text: 3, savedAt: 1 }, "w53-002": text("가") }))).toEqual({ "w53-002": text("가") });
    expect(parseDrafts("[]")).toEqual({});
  });

  it("瀏覽器不給存時不會出錯", () => {
    const broken = { ...brokenStorage, removeItem: () => {} };

    expect(() => saveDraft("alice", "w53-001", text("가"), broken)).not.toThrow();
    expect(rawDrafts("alice", broken)).toBeNull();
  });
});

describe("模擬寫作沒交卷的那一份", () => {
  const session: WritingMockSession = { seed: 7, chart: "w53-002", essay: "w54-001", texts: { chart: "가", essay: "" }, clock: { leftMs: 1_000, since: null } };

  it("存在帶使用者 id 的 key，讀得回來", () => {
    const store = storeOf();
    writeWritingMock("alice", session, store);

    expect([...store.data.keys()]).toEqual([writingMockKey("alice")]);
    expect(parseWritingMock(store.data.get(writingMockKey("alice")) ?? null)).toEqual(session);
  });

  it("形狀不對的當成沒有", () => {
    expect(parseWritingMock(JSON.stringify({ ...session, texts: { chart: "가" } }))).toBeNull();
    expect(parseWritingMock("{")).toBeNull();
    expect(parseWritingMock(null)).toBeNull();
  });
});
