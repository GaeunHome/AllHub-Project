import { describe, expect, it } from "vitest";
import { WRITING_PROMPTS, mockPair, mockPairFor } from "../writing";

const charts = WRITING_PROMPTS.filter((prompt) => prompt.type === 53).map((prompt) => prompt.id);
const essays = WRITING_PROMPTS.filter((prompt) => prompt.type === 54).map((prompt) => prompt.id);

describe("模擬寫作挑哪兩題", () => {
  it("同一個種子一定是同一份，重新整理或回來繼續不會換題", () => {
    expect(mockPair(7)).toEqual(mockPair(7));
  });

  it("連續的種子把 53 與 54 的每一種組合都輪過一次", () => {
    const pairs = new Set(Array.from({ length: charts.length * essays.length }, (_, i) => mockPair(i + 1)).map((pair) => `${pair?.chart.id}+${pair?.essay.id}`));

    expect(pairs.size).toBe(charts.length * essays.length);
  });

  it("網址帶了題目時照網址：題庫加題或拿掉題目後，沒交卷的那一份還接得回來", () => {
    const other = mockPair(1)!;
    const pair = mockPairFor(1, { chart: charts.at(-1), essay: essays.at(-1) });

    expect(pair?.chart.id).toBe(charts.at(-1));
    expect(pair?.essay.id).toBe(essays.at(-1));
    expect(pair).not.toEqual(other);
  });

  it("網址的題目不是 53、54 或不在題庫裡時，照種子挑", () => {
    expect(mockPairFor(1, { chart: essays[0], essay: charts[0] })).toEqual(mockPair(1));
    expect(mockPairFor(1, { chart: "w53-999", essay: essays[0] })).toEqual(mockPair(1));
    expect(mockPairFor(1, {})).toEqual(mockPair(1));
  });
});
