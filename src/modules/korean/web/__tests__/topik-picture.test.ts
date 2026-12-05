import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TopikPicture } from "../../lib/topik-rules";
import { TopikPictureView } from "../components/topik-picture";

const VIEW_WIDTH = 200;
// 外框線有寬度 貼齊圖框時右邊那條線會被切掉一半 所以留一點邊
const EDGE = 1;

const rects = (picture: TopikPicture) =>
  [...renderToStaticMarkup(createElement(TopikPictureView, { picture })).matchAll(/<rect class="kr-pic-wood" x="([-\d.]+)"[^>]* width="([\d.]+)"/g)].map((m) => ({ left: Number(m[1]), right: Number(m[1]) + Number(m[2]) }));

describe("TOPIK 看圖題的插圖", () => {
  it("桌子放在最右邊一格時整張畫在圖框裡（題庫的看圖題曾被右邊切掉）", () => {
    const [table] = rects({ scene: "indoor", items: [{ el: "table", at: 4 }], alt: "桌子" });

    expect(table.left).toBeGreaterThanOrEqual(EDGE);
    expect(table.right).toBeLessThanOrEqual(VIEW_WIDTH - EDGE);
  });

  it("桌子放在最左邊一格時也整張畫在圖框裡", () => {
    const [table] = rects({ scene: "indoor", items: [{ el: "table", at: 0 }], alt: "桌子" });

    expect(table.left).toBeGreaterThanOrEqual(EDGE);
    expect(table.right).toBeLessThanOrEqual(VIEW_WIDTH - EDGE);
  });
});
