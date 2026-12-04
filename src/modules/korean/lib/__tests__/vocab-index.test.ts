import { describe, expect, it } from "vitest";
import index from "../content/vocab/index.json";
import { levelProgress, nextNewCards } from "../vocab-index";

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
