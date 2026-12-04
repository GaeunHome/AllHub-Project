import { describe, expect, it } from "vitest";
import { DOUBLE_FINALS, FINALS, INITIALS, MEDIALS, composeSyllable, decomposeSyllable, finalSound, isolatedReading, romanize, sayJamo } from "../hangul";

// 答案照 Unicode 標準的韓文音節區 U+AC00 到 U+D7A3 與國立國語院的標準發音法 羅馬字表記法

describe("組字與拆字（Unicode 的韓文音節公式）", () => {
  it("가 是第一個音節 U+AC00，힣 是最後一個 U+D7A3", () => {
    expect(composeSyllable({ initial: "ㄱ", medial: "ㅏ", final: "" })?.codePointAt(0)).toBe(0xac00);
    expect(composeSyllable({ initial: "ㅎ", medial: "ㅣ", final: "ㅎ" })?.codePointAt(0)).toBe(0xd7a3);
  });

  it("ㅎ＋ㅏ＋ㄴ 是 한（U+D55C），한 拆回 ㅎ ㅏ ㄴ", () => {
    expect(composeSyllable({ initial: "ㅎ", medial: "ㅏ", final: "ㄴ" })).toBe("한");
    expect(decomposeSyllable("한")).toEqual({ initial: "ㅎ", medial: "ㅏ", final: "ㄴ" });
  });

  it("닭 的終聲是雙收音 ㄺ，값 是 ㅄ", () => {
    expect(decomposeSyllable("닭")).toEqual({ initial: "ㄷ", medial: "ㅏ", final: "ㄺ" });
    expect(decomposeSyllable("값")?.final).toBe("ㅄ");
  });

  it("每個初聲、中聲、終聲的組合都能拆回原樣：一共 11,172 個音節", () => {
    let count = 0;
    for (const initial of INITIALS)
      for (const medial of MEDIALS)
        for (const final of FINALS) {
          const text = composeSyllable({ initial, medial, final })!;
          expect(decomposeSyllable(text)).toEqual({ initial, medial, final });
          count++;
        }
    expect(count).toBe(11_172);
  });

  it("不是一個韓文音節的拆不開；不是字母表裡的組不出來", () => {
    expect(decomposeSyllable("ㄱ")).toBeNull();
    expect(decomposeSyllable("한국")).toBeNull();
    expect(decomposeSyllable("A")).toBeNull();
    expect(composeSyllable({ initial: "ㅏ", medial: "ㄱ", final: "" })).toBeNull();
  });
});

describe("收音的代表音（標準發音法第 8 到 11 條）", () => {
  it("收音只有 7 種聲音：ㅋ ㄲ 念 ㄱ，ㅅ ㅆ ㅈ ㅊ ㅌ ㅎ 念 ㄷ，ㅍ 念 ㅂ", () => {
    expect(["ㄱ", "ㅋ", "ㄲ"].map(finalSound)).toEqual(["ㄱ", "ㄱ", "ㄱ"]);
    expect(["ㄷ", "ㅅ", "ㅆ", "ㅈ", "ㅊ", "ㅌ", "ㅎ"].map(finalSound)).toEqual(Array(7).fill("ㄷ"));
    expect(["ㅂ", "ㅍ"].map(finalSound)).toEqual(["ㅂ", "ㅂ"]);
  });

  it("雙收音：ㄺ ㄻ ㄿ 念右邊，其他念左邊", () => {
    expect(DOUBLE_FINALS.map((final) => `${final}${finalSound(final)}`)).toEqual(["ㄳㄱ", "ㄵㄴ", "ㄶㄴ", "ㄺㄱ", "ㄻㅁ", "ㄼㄹ", "ㄽㄹ", "ㄾㄹ", "ㄿㅂ", "ㅀㄹ", "ㅄㅂ"]);
  });

  it("一個字單獨念：닭 [닥]、값 [갑]、옷 [옫]、앞 [압]，沒有收音的不變", () => {
    expect(["닭", "값", "옷", "앞", "부", "한"].map(isolatedReading)).toEqual(["닥", "갑", "옫", "압", "부", "한"]);
  });
});

describe("羅馬拼音與念字母用的字", () => {
  it("한 是 han、닭 是 dak、값 是 gap、꽃 是 kkot、아 是 a", () => {
    expect(["한", "닭", "값", "꽃", "아", "의"].map(romanize)).toEqual(["han", "dak", "gap", "kkot", "a", "ui"]);
  });

  it("子音配 ㅏ 念（ㄱ 念 가），母音配不發音的 ㅇ（ㅓ 念 어）", () => {
    expect(["ㄱ", "ㄲ", "ㅇ", "ㅓ", "ㅢ"].map(sayJamo)).toEqual(["가", "까", "아", "어", "의"]);
  });
});
