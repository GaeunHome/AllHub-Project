import { describe, expect, it } from "vitest";
import index from "../content/vocab/index.json";
import { levelFiles, levelOfCard, levelProgress, nextNewCards, vocabLevelOf } from "../vocab-index";

// 站長的決定 新單字照舊 A 級學完才輪到 B 級 單字庫的卡片 A 與 B 各一列

const idsOf = (prefix: string) =>
  Object.entries(index.files)
    .filter(([name]) => name.startsWith(prefix))
    .flatMap(([, ids]) => ids);
const A = idsOf("a-");
const B = idsOf("b-");

describe("新單字的順序：A 級學完才輪到 B 級", () => {
  it("A 級還有沒學的，先出完 A 級剩下的，才接 B 級的第一個", () => {
    expect(nextNewCards(new Set(A.slice(0, 955)), 10)).toEqual([...A.slice(955), ...B.slice(0, 3)]);
  });

  it("A 級都學過的人接著學 B 級，照 B 級的順序", () => {
    expect(nextNewCards(new Set(A), 10)).toEqual(B.slice(0, 10));
  });
});

describe("單字庫的進度：初級 A 與中級 B 各算各的", () => {
  it("A 級 962 個、B 級 2067 個；學完 A 又學了 120 個 B 是 962 / 962 與 120 / 2067", () => {
    expect(levelProgress([...A, ...B.slice(0, 120)])).toEqual([
      { level: "A", learned: 962, total: 962 },
      { level: "B", learned: 120, total: 2067 },
    ]);
  });

  it("還沒學過的等級是 0，認不得的卡（拿掉的詞）與重複的 id 不算", () => {
    expect(levelProgress(["w:0", A[0], A[0], A[1]])).toEqual([
      { level: "A", learned: 2, total: 962 },
      { level: "B", learned: 0, total: 2067 },
    ]);
  });
});

describe("單字庫頁的等級：網址的 ?level= 選初級 A 或中級 B，只載入那一級的詞庫檔", () => {
  it("沒帶或認不得的是初級 A，b 或 B 是中級 B", () => {
    expect([undefined, "", "c", "x", ["b"]].map(vocabLevelOf)).toEqual(["A", "A", "A", "A", "A"]);
    expect(["b", "B"].map(vocabLevelOf)).toEqual(["B", "B"]);
  });

  it("初級 A 的檔裝的剛好是 A 級 962 個，中級 B 的是 B 級 2067 個", () => {
    const files: Record<string, string[]> = index.files;
    const idsOfFiles = (names: string[]) => names.flatMap((name) => files[name]);

    expect(idsOfFiles(levelFiles("A"))).toEqual(A);
    expect(idsOfFiles(levelFiles("B"))).toEqual(B);
    expect([A.length, B.length]).toEqual([962, 2067]);
  });

  it("每張卡屬於哪一級，認不得的卡（拿掉的詞、文法卡）沒有等級", () => {
    expect([A[0], B[0], "w:1", "g:grammar-ipnida"].map(levelOfCard)).toEqual(["A", "B", undefined, undefined]);
  });
});
