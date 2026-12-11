import { describe, expect, it } from "vitest";
import index from "../content/vocab/index.json";
import { levelFiles, levelOfCard, levelProgress, nextNewCards, vocabLevelOf } from "../vocab-index";

// 站長的決定 新單字照舊 A 級學完才輪到 B 級 B 級學完才輪到 C 級 單字庫的卡片每個等級一列

const idsOf = (prefix: string) =>
  Object.entries(index.files)
    .filter(([name]) => name.startsWith(prefix))
    .flatMap(([, ids]) => ids);
const A = idsOf("a-");
const B = idsOf("b-");
const C = idsOf("c-");

describe("新單字的順序：A 級學完才輪到 B 級", () => {
  it("A 級還有沒學的，先出完 A 級剩下的，才接 B 級的第一個", () => {
    expect(nextNewCards(new Set(A.slice(0, 955)), 10)).toEqual([...A.slice(955), ...B.slice(0, 3)]);
  });

  it("A 級都學過的人接著學 B 級，照 B 級的順序", () => {
    expect(nextNewCards(new Set(A), 10)).toEqual(B.slice(0, 10));
  });

  it("B 級還有沒學的，先出完 B 級剩下的，才接 C 級的第一個", () => {
    expect(nextNewCards(new Set([...A, ...B.slice(0, B.length - 2)]), 5)).toEqual([...B.slice(-2), ...C.slice(0, 3)]);
  });
});

describe("單字庫的進度：初級 A、中級 B 與高級 C 各算各的", () => {
  it("A 級 962 個、B 級 2067 個、C 級 2827 個；學完 A 又學了 120 個 B 是 962 / 962、120 / 2067 與 0 / 2827", () => {
    expect(levelProgress([...A, ...B.slice(0, 120)])).toEqual([
      { level: "A", learned: 962, total: 962 },
      { level: "B", learned: 120, total: 2067 },
      { level: "C", learned: 0, total: 2827 },
    ]);
  });

  it("還沒學過的等級是 0，認不得的卡（拿掉的詞）與重複的 id 不算", () => {
    expect(levelProgress(["w:0", A[0], A[0], A[1]])).toEqual([
      { level: "A", learned: 2, total: 962 },
      { level: "B", learned: 0, total: 2067 },
      { level: "C", learned: 0, total: 2827 },
    ]);
  });
});

describe("單字庫頁的等級：網址的 ?level= 選初級 A 或中級 B，只載入那一級的詞庫檔", () => {
  it("沒帶或認不得的是初級 A，b 或 B 是中級 B，c 或 C 是高級 C", () => {
    expect([undefined, "", "d", "x", ["b"]].map(vocabLevelOf)).toEqual(["A", "A", "A", "A", "A"]);
    expect(["b", "B"].map(vocabLevelOf)).toEqual(["B", "B"]);
    expect(["c", "C"].map(vocabLevelOf)).toEqual(["C", "C"]);
  });

  it("初級 A 的檔裝的剛好是 A 級 962 個，中級 B 的是 B 級 2067 個，高級 C 的是 C 級 2827 個", () => {
    const files: Record<string, string[]> = index.files;
    const idsOfFiles = (names: string[]) => names.flatMap((name) => files[name]);

    expect(idsOfFiles(levelFiles("A"))).toEqual(A);
    expect(idsOfFiles(levelFiles("B"))).toEqual(B);
    expect(idsOfFiles(levelFiles("C"))).toEqual(C);
    expect([A.length, B.length, C.length]).toEqual([962, 2067, 2827]);
  });

  it("每張卡屬於哪一級，認不得的卡（拿掉的詞、文法卡）沒有等級", () => {
    expect([A[0], B[0], "w:1", "g:grammar-ipnida"].map(levelOfCard)).toEqual(["A", "B", undefined, undefined]);
  });
});
