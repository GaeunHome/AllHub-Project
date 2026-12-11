import { describe, expect, it } from "vitest";
import { blankMatch, countCells, layoutSheet, lengthItemScore, lengthState, mockItemId, parseWritingItem, writingItemId, writingLengthItemId } from "../writing-rules";

// 原稿紙一列 20 格 段落開頭空一格 數字與英文兩個字一格 標點一格 句號與逗號後面不再空一格
// 問號與驚嘆號後面空一格 空格落在一列的開頭不寫 句號落在一列的開頭跟前一列最後一個字擠在同一格
const nineteen = "가".repeat(19);

describe("原稿紙的格數（照 TOPIK 原稿紙的寫法手算）", () => {
  it("段落開頭空一格：안녕 用掉 3 格", () => {
    expect(countCells("안녕")).toBe(3);
  });

  it("沒有字是 0 格，只有空白與空行也是 0 格", () => {
    expect(countCells("")).toBe(0);
    expect(countCells("  \n\n ")).toBe(0);
  });

  it("每個空格佔一格，連續好幾個空格只算一格，頭尾的空格不算", () => {
    expect(countCells("가 나")).toBe(4);
    expect(countCells("가   나")).toBe(4);
    expect(countCells("  가 나  ")).toBe(4);
  });

  it("數字兩個一格：2024년 是 20、24、년 三格，123 是 12、3 兩格", () => {
    expect(countCells("2024년")).toBe(4);
    expect(countCells("123")).toBe(3);
    expect(layoutSheet("2024년").map((cell) => cell.text)).toEqual(["", "20", "24", "년"]);
  });

  it("英文也是兩個一格：SNS를 是 SN、S、를", () => {
    expect(layoutSheet("SNS를").map((cell) => cell.text)).toEqual(["", "SN", "S", "를"]);
  });

  it("句號與逗號後面不再空一格：가. 나 與 가, 나 都是 4 格", () => {
    expect(countCells("가. 나")).toBe(4);
    expect(countCells("가, 나")).toBe(4);
  });

  it("問號與驚嘆號後面空一格：가? 나 是 5 格", () => {
    expect(countCells("가? 나")).toBe(5);
    expect(countCells("가! 나")).toBe(5);
  });

  it("換段時上一段剩下的格子也算：가 換段再寫 나 是 20 加 2 共 22 格，中間的空行不算", () => {
    expect(countCells("가\n나")).toBe(22);
    expect(countCells("가\n\n\n나")).toBe(22);
  });

  it("空格落在一列的開頭不寫：空一格加 19 個字剛好寫滿第一列，後面的空格不佔第二列的格子", () => {
    expect(countCells(`${nineteen} 나`)).toBe(21);
  });

  it("句號落在一列的開頭時跟第一列最後一個字擠在同一格，不另外佔一格", () => {
    expect(countCells(`${nineteen}.`)).toBe(20);
    expect(countCells(`${nineteen}. 나`)).toBe(21);
    expect(layoutSheet(`${nineteen}.`)[19]).toEqual({ text: "가", kind: "char", tail: "." });
  });

  it("Windows 的換行也當成換段", () => {
    expect(countCells("가\r\n나")).toBe(22);
  });
});

describe("53 與 54 題的字數範圍", () => {
  it("53 題是 200 到 300 字，兩端都算在範圍內", () => {
    expect([199, 200, 300, 301].map((count) => lengthState(53, count))).toEqual(["short", "ok", "ok", "over"]);
  });

  it("54 題是 600 到 700 字", () => {
    expect([599, 600, 700, 701].map((count) => lengthState(54, count))).toEqual(["short", "ok", "ok", "over"]);
  });
});

describe("寫作的進度存在 korean_progress（不改資料表）", () => {
  it("自評一題一列 write:<題目>，字數另外一列 write:<題目>:len，模擬寫作 write:mock:<題目>", () => {
    expect(writingItemId("w53-001")).toBe("write:w53-001");
    expect(writingLengthItemId("w53-001")).toBe("write:w53-001:len");
    expect(mockItemId("w54-002")).toBe("write:mock:w54-002");
  });

  it("讀得回是哪一題、哪一種；格式不對的不認得", () => {
    expect(parseWritingItem("write:w51-003")).toEqual({ kind: "score", prompt: "w51-003" });
    expect(parseWritingItem("write:w53-001:len")).toEqual({ kind: "length", prompt: "w53-001" });
    expect(parseWritingItem("write:mock:w54-004")).toEqual({ kind: "mock", prompt: "w54-004" });
    expect(["write:", "write:w55-001", "write:w53-1", "write:w53-001:x", "write:mock:w53-001:len", "lesson:w53-001", "write:w53-001 "].map(parseWritingItem)).toEqual([null, null, null, null, null, null, null]);
  });

  it("best_score 最多 100，字數除以 10 四捨五入存，1,000 字以上存 100", () => {
    expect([0, 4, 5, 268, 704, 1000, 1500].map(lengthItemScore)).toEqual([0, 0, 1, 27, 70, 100, 100]);
  });
});

describe("51 與 52 題：寫的答案跟參考答案比", () => {
  const blank = { answer: "알려 주시면 좋겠습니다", also: ["알려 주시기 바랍니다"] };

  it("跟參考答案一樣：多打的空格與最後的句號不算不一樣", () => {
    expect(blankMatch("알려 주시면 좋겠습니다", blank)).toBe("answer");
    expect(blankMatch("  알려  주시면 좋겠습니다. ", blank)).toBe("answer");
  });

  it("空格後面已經有問號時，多打的問號或驚嘆號也不算不一樣", () => {
    const question = { answer: "수업을 들을 수 있을까요", also: ["신청할 수 있을까요"] };

    expect(blankMatch("수업을 들을 수 있을까요?", question)).toBe("answer");
    expect(blankMatch("신청할 수 있을까요?!", question)).toBe("also");
  });

  it("是也可以的寫法之一", () => {
    expect(blankMatch("알려 주시기 바랍니다", blank)).toBe("also");
  });

  it("都不一樣或沒寫是 null，要自己對照", () => {
    expect(blankMatch("알려 주세요", blank)).toBeNull();
    expect(blankMatch("", blank)).toBeNull();
  });

  it("띄어쓰기不同就不算一樣：알려주시면 좋겠습니다 要自己對照", () => {
    expect(blankMatch("알려주시면 좋겠습니다", blank)).toBeNull();
  });
});
