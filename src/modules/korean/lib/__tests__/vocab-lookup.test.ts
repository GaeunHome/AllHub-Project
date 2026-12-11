import { describe, expect, it } from "vitest";
import { findInVocab } from "../vocab-lookup";

// 詞庫是國語院的學習用詞彙 意思照韓國語基礎辭典 答案是那個詞的原形與詞性
const found = async (word: string) => (await findInVocab(word)).map((entry) => `${entry.ko} ${entry.pos}`);

describe("查單字：字幕裡的詞對到韓文學習的詞庫（初級 A、中級 B 與高級 C）", () => {
  it("名詞去掉助詞後直接對：날씨가 → 날씨、학교에서 → 학교", async () => {
    expect(await found("날씨가")).toEqual(["날씨 名詞"]);
    expect(await found("학교에서")).toEqual(["학교 名詞"]);
  });

  it("用言照原形對：좋네요 → 좋다、먹었어요 → 먹다、더워요 → 덥다、몰라요 → 모르다、바빠요 → 바쁘다", async () => {
    expect(await found("좋네요")).toEqual(["좋다 形容詞"]);
    // C 級另外收了 귀가 먹다 那個耳聾的 먹다 同形詞都列 意思是吃的照詞庫順序排前面
    expect((await findInVocab("먹었어요")).map((entry) => `${entry.ko} ${entry.pos} ${entry.level}`)).toEqual(["먹다 動詞 A", "먹다 動詞 C"]);
    expect(await found("더워요")).toEqual(["덥다 形容詞"]);
    expect(await found("몰라요")).toEqual(["모르다 動詞"]);
    expect(await found("바빠요")).toEqual(["바쁘다 形容詞"]);
  });

  it("공부했어요：先列 공부하다，再列名詞 공부", async () => {
    expect(await found("공부했어요")).toEqual(["공부하다 動詞", "공부 名詞"]);
  });

  it("同形詞都列出來：들어요 有 듣다 與兩個 들다；정말 有副詞、名詞與感嘆詞", async () => {
    expect(await found("들어요")).toEqual(expect.arrayContaining(["듣다 動詞", "들다 動詞"]));
    expect((await findInVocab("들어요")).filter((entry) => entry.ko === "들다")).toHaveLength(2);
    expect(await found("정말")).toEqual(expect.arrayContaining(["정말 副詞", "정말 名詞", "정말 感嘆詞"]));
  });

  it("去掉助詞的候選只對名詞這類，不會把 아이 拆成 아 再對到感嘆詞", async () => {
    expect(await found("아이")).not.toContain("아 感嘆詞");
  });

  it("나는：先是代名詞 나（我），之後才是 나다、날다 這類用言", async () => {
    expect((await found("나는"))[0]).toBe("나 代名詞");
  });

  it("詞本身就是兩個字以上的名詞時不再猜用言：가게 不會多出 가다、남자 不會多出 남다", async () => {
    expect(await found("가게")).toEqual(["가게 名詞"]);
    expect(await found("남자")).toEqual(["남자 名詞"]);
  });

  it("一個字的詞照樣猜用言：와 是感嘆詞，也可能是 오다 的 반말", async () => {
    expect(await found("와")).toEqual(expect.arrayContaining(["와 感嘆詞", "오다 動詞"]));
  });

  it("詞庫裡沒有的詞回空的", async () => {
    expect(await findInVocab("유튜브")).toEqual([]);
    expect(await findInVocab("!!")).toEqual([]);
  });

  it("每一筆都是詞庫裡的卡片 id（w: 開頭）", async () => {
    for (const entry of await findInVocab("공부했어요")) expect(entry.id).toMatch(/^w:\d+$/);
  });
});
