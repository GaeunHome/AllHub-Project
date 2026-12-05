import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findPaper, paperItems } from "../../lib/topik";
import { QuestionStem } from "../components/topik-parts";

const fullPaper = () => paperItems(findPaper("full-01")!);

const stemOf = (no: number) => {
  const item = fullPaper().find((entry) => entry.no === no)!;
  const html = renderToStaticMarkup(createElement(QuestionStem, { item }));
  return { html, askAt: html.indexOf(item.askZh), passageAt: html.indexOf(item.passage!.ko[0]) };
};

describe("TOPIK 題目與短文的順序", () => {
  it("第 57、58 題照正式考卷先寫說明再放 (가)～(라) 的句子", () => {
    for (const no of [57, 58]) {
      const { askAt, passageAt } = stemOf(no);

      expect(askAt).toBeGreaterThanOrEqual(0);
      expect(askAt).toBeLessThan(passageAt);
    }
  });

  it("一篇考兩題的長文照正式考卷先放短文再問", () => {
    const { askAt, passageAt } = stemOf(49);

    expect(passageAt).toBeGreaterThanOrEqual(0);
    expect(passageAt).toBeLessThan(askAt);
  });
});
