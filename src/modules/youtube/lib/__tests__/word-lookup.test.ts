import { describe, expect, it } from "vitest";
import { krdictSearchUrl, subtitleWords } from "../word-lookup";

describe("查單字：字幕這一句照空白拆成詞", () => {
  it("照空白拆開，頭尾的標點拿掉", () => {
    expect(subtitleWords("오늘 날씨가 정말 좋네요!")).toEqual(["오늘", "날씨가", "정말", "좋네요"]);
    expect(subtitleWords("“진짜?” 그래요...")).toEqual(["진짜", "그래요"]);
  });

  it("兩行的字幕也照空白拆；同一個詞只留一個", () => {
    expect(subtitleWords("가자\n가자 빨리")).toEqual(["가자", "빨리"]);
  });

  it("沒有韓文的（音樂符號、英文、數字）不列出來", () => {
    expect(subtitleWords("♪ OK 2026 [음악]")).toEqual(["음악"]);
    expect(subtitleWords("")).toEqual([]);
  });
});

describe("查不到時連到韓國語基礎辭典", () => {
  it("搜尋網址帶 UTF-8 編碼的詞（안녕 是 EC 95 88 EB 85 95）", () => {
    expect(krdictSearchUrl("안녕")).toBe("https://krdict.korean.go.kr/kor/dicSearch/search?mainSearchWord=%EC%95%88%EB%85%95");
  });

  it("詞裡的 & 這類字元也編碼，不會變成另一個參數", () => {
    expect(krdictSearchUrl("가&b=1")).toBe("https://krdict.korean.go.kr/kor/dicSearch/search?mainSearchWord=%EA%B0%80%26b%3D1");
  });
});
