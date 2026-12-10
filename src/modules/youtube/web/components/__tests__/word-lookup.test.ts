import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { buttonsOf, markup, textOf } from "@/dev/test-helpers";
import type { LookupEntry } from "../../../lib/word-lookup";

vi.mock("@/core/ui/toast", () => import("@/dev/toast-stub"));

const { NotInVocab, WordEntryCard, WordLookup } = await import("../word-lookup");

const ENTRY: LookupEntry = {
  id: "w:60630",
  ko: "날씨",
  pron: "날씨",
  pos: "名詞",
  level: "初級 A",
  zh: "天氣",
  example: { ko: "날씨가 추워요.", zh: "天氣很冷。", source: "例句出自韓國語基礎辭典" },
  inReview: false,
};

describe("查單字的面板", () => {
  it("列出這一句的詞，每個詞是一顆按鈕，標成韓文", () => {
    const html = markup(createElement(WordLookup, { line: "오늘 날씨가 정말 좋네요" }));

    expect(buttonsOf(html)).toEqual(expect.arrayContaining(["오늘", "날씨가", "정말", "좋네요"]));
    expect(html).toMatch(/<div[^>]*lang="ko"[^>]*>(?:(?!<\/div>).)*날씨가/);
  });

  it("這個時間點沒有字幕：寫出來，不列空的按鈕", () => {
    const html = markup(createElement(WordLookup, { line: "" }));

    expect(textOf(html)).toContain("這個時間點沒有韓文字幕");
    expect(buttonsOf(html).filter((text) => text !== "")).toEqual([]);
  });
});

describe("查到的詞", () => {
  it("原形、發音、詞性、等級、中文與例句；還沒在複習裡的有「加進單字複習」", () => {
    const html = markup(createElement(WordEntryCard, { entry: ENTRY, state: "idle", onAdd: () => {} }));
    const text = textOf(html, { spaced: true });

    for (const part of ["날씨", "[날씨]", "名詞", "初級 A", "天氣", "날씨가 추워요.", "天氣很冷。"]) expect(text).toContain(part);
    expect(buttonsOf(html)).toContain("加進單字複習");
  });

  it("已經在複習裡的：不給按鈕，寫「已經在複習裡」", () => {
    const html = markup(createElement(WordEntryCard, { entry: { ...ENTRY, inReview: true }, state: "idle", onAdd: () => {} }));

    expect(textOf(html)).toContain("已經在複習裡");
    expect(buttonsOf(html)).not.toContain("加進單字複習");
  });

  it("剛加進去的：按鈕換成「已加進複習」；伺服器說本來就有的寫「已經在複習裡」", () => {
    expect(textOf(markup(createElement(WordEntryCard, { entry: ENTRY, state: "added", onAdd: () => {} })))).toContain("已加進複習");
    expect(textOf(markup(createElement(WordEntryCard, { entry: ENTRY, state: "exists", onAdd: () => {} })))).toContain("已經在複習裡");
  });
});

describe("詞庫裡沒有的詞", () => {
  it("寫「詞庫裡沒有這個詞」，連到韓國語基礎辭典的搜尋：開新分頁、不帶 opener 與 referrer", () => {
    const html = markup(createElement(NotInVocab, { word: "안녕" }));
    const link = html.match(/<a\b[^>]*>/)?.[0] ?? "";

    expect(textOf(html)).toContain("詞庫裡沒有這個詞");
    expect(link).toContain('href="https://krdict.korean.go.kr/kor/dicSearch/search?mainSearchWord=%EC%95%88%EB%85%95"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
  });
});
