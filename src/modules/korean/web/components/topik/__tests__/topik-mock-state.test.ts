import { describe, expect, it } from "vitest";
import { findPaper, paperItems } from "../../../../lib/topik";
import { pauseClock, remainingMs } from "../../../../lib/topik-rules";
import { chooseAnswer, markHeard, mockAnswers, scriptToPlay, startSession, toggleFlag } from "../topik-mock-state";

// 模擬考作答中的變化 規則見韓文學習的 CLAUDE.md 的模擬考與成績存法

const MINUTE = 60_000;
const T0 = Date.parse("2026-12-04T10:00:00Z");
const AT = "2026-12-04T11:40:00.000Z";
const PAPER = { id: "full-01", title: "TOPIK I 模擬考 第 1 回", href: "/korean/topik/mock/full-01", seed: null, minutes: 100 };
const QUESTIONS = ["listen-reply-101", "read-topic-101"];

const items = paperItems(findPaper("full-01")!);
const listenItem = items.find((item) => item.section === "listen" && new Set(item.script?.map((line) => line.who)).size === 2)!;
const readItem = items.find((item) => item.section === "read")!;

describe("模擬考的開始與繼續作答", () => {
  it("開始新的一份：整份的時間從頭算，從第一題開始，沒有答案、標記與聽過的題組", () => {
    const session = startSession(PAPER, QUESTIONS, null, T0);

    expect(session).toMatchObject({ paper: "full-01", href: PAPER.href, questions: QUESTIONS, chosen: {}, flags: [], heard: [], current: 0 });
    expect(remainingMs(session.clock, T0 + 30 * MINUTE)).toBe(70 * MINUTE);
  });

  it("離開這一頁時暫停計時，回來按繼續作答：答案、標記、聽過的與題號都留著，離開的那段時間不算", () => {
    const started = startSession(PAPER, QUESTIONS, null, T0);
    const stored = { ...started, chosen: { "listen-reply-101": 3 }, flags: ["read-topic-101"], heard: ["listen-reply-101"], current: 1, clock: pauseClock(started.clock, T0 + 10 * MINUTE) };
    const back = T0 + 5 * 60 * MINUTE;

    const resumed = startSession(PAPER, QUESTIONS, stored, back);

    expect(resumed).toMatchObject({ chosen: { "listen-reply-101": 3 }, flags: ["read-topic-101"], heard: ["listen-reply-101"], current: 1 });
    expect(remainingMs(resumed.clock, back + 5 * MINUTE)).toBe(85 * MINUTE);
  });
});

describe("聽力每個題組念兩次，開始念就算聽過，不能重聽", () => {
  it("沒聽過的聽力題組照對話稿的順序念，兩個人用不同的音高", () => {
    const lines = scriptToPlay(listenItem, [])!;
    const pitchOf = (who: string) => new Set(listenItem.script!.flatMap((line, i) => (line.who === who ? [lines[i].pitch] : [])));

    expect(lines.map((line) => line.text)).toEqual(listenItem.script!.map((line) => line.ko));
    expect(pitchOf("w").size).toBe(1);
    expect(pitchOf("m").size).toBe(1);
    expect([...pitchOf("w")]).not.toEqual([...pitchOf("m")]);
  });

  it("聽過的題組與閱讀題都不念", () => {
    const session = markHeard(startSession(PAPER, QUESTIONS, null, T0), listenItem.setId);

    expect(session.heard).toEqual([listenItem.setId]);
    expect(scriptToPlay(listenItem, session.heard)).toBeNull();
    expect(scriptToPlay(readItem, [])).toBeNull();
  });
});

describe("作答與標記", () => {
  it("改選只換那一題；標記再按一次取消，其他題的標記留著", () => {
    const start = startSession(PAPER, QUESTIONS, null, T0);
    const answered = chooseAnswer(chooseAnswer(chooseAnswer(start, "listen-reply-101", 1), "read-topic-101", 4), "listen-reply-101", 2);
    const flagged = toggleFlag(toggleFlag(answered, "read-topic-101"), "listen-reply-101");

    expect(answered.chosen).toEqual({ "listen-reply-101": 2, "read-topic-101": 4 });
    expect(flagged.flags).toEqual(["read-topic-101", "listen-reply-101"]);
    expect(toggleFlag(flagged, "read-topic-101").flags).toEqual(["listen-reply-101"]);
  });
});

describe("交卷時每題一筆送出", () => {
  it("item 是 topik:<卷>:<題目>，score 是選了第幾個、沒答是 0，同一次交卷的時間一樣，只送這一份的題目", () => {
    const entries = mockAnswers("full-01", QUESTIONS, { "listen-reply-101": 2, "listen-reply-999": 1 }, new Date(AT));

    expect(entries).toEqual([
      { item: "topik:full-01:listen-reply-101", score: 2, at: AT },
      { item: "topik:full-01:read-topic-101", score: 0, at: AT },
    ]);
  });
});
