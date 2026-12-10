import { describe, expect, it } from "vitest";
import { lemmaCandidates } from "../lemma";

// 答案照韓文文法 助詞與語尾的接法與不規則變化 不是照程式抄的
const forms = (word: string) => lemmaCandidates(word).map((candidate) => candidate.form);
const nouns = (word: string) => lemmaCandidates(word).filter((candidate) => candidate.kind === "noun").map((candidate) => candidate.form);
const predicates = (word: string) => lemmaCandidates(word).filter((candidate) => candidate.kind === "predicate").map((candidate) => candidate.form);

describe("查單字：從字幕裡的詞找原形的候選", () => {
  it("先去掉標點，原本的詞自己也是候選（名詞直接對詞庫）", () => {
    expect(forms("오늘,")[0]).toBe("오늘");
    expect(forms("“정말?!”")[0]).toBe("정말");
    expect(forms("...")).toEqual([]);
    expect(forms("OK")).toEqual([]);
  });

  it("名詞後面的助詞：날씨가 → 날씨、학교에서 → 학교、저는 → 저、친구를 → 친구", () => {
    expect(nouns("날씨가")).toContain("날씨");
    expect(nouns("학교에서")).toContain("학교");
    expect(nouns("저는")).toContain("저");
    expect(nouns("친구를")).toContain("친구");
    expect(nouns("사람이")).toContain("사람");
    expect(nouns("책을")).toContain("책");
    expect(nouns("집에")).toContain("집");
    expect(nouns("동생한테")).toContain("동생");
    expect(nouns("어머니의")).toContain("어머니");
    expect(nouns("버스로")).toContain("버스");
    expect(nouns("지하철로")).toContain("지하철");
    expect(nouns("기차로")).toContain("기차");
    expect(nouns("학교까지")).toContain("학교");
  });

  it("兩個助詞連在一起也拆得開：학교에서는 → 학교、저도요 → 저、친구하고만 → 친구", () => {
    expect(nouns("학교에서는")).toContain("학교");
    expect(nouns("저도요")).toContain("저");
    expect(nouns("친구하고만")).toContain("친구");
  });

  it("助詞的接法不對時不拆：母音結尾後面不會接 이、子音結尾後面不會接 가", () => {
    // 아이 是一個詞 不是 아 加主格助詞
    expect(nouns("아이")).not.toContain("아");
    expect(nouns("책가")).not.toContain("책");
  });

  it("名詞加 이다：학생이에요、친구예요、의사입니다 → 名詞", () => {
    expect(nouns("학생이에요")).toContain("학생");
    expect(nouns("친구예요")).toContain("친구");
    expect(nouns("의사입니다")).toContain("의사");
  });

  it("規則的語尾：좋네요 → 좋다、먹었어요 → 먹다，還有 -습니다 -ㅂ니다 -는데 -고 -지만 -아서/어서 -(으)면 -(으)세요 -겠- -지", () => {
    expect(predicates("좋네요")).toContain("좋다");
    expect(predicates("먹었어요")).toContain("먹다");
    expect(predicates("먹어요")).toContain("먹다");
    expect(predicates("좋아요")).toContain("좋다");
    expect(predicates("먹습니다")).toContain("먹다");
    expect(predicates("갑니다")).toContain("가다");
    expect(predicates("먹는데")).toContain("먹다");
    expect(predicates("좋은데")).toContain("좋다");
    expect(predicates("먹고")).toContain("먹다");
    expect(predicates("먹지만")).toContain("먹다");
    expect(predicates("먹어서")).toContain("먹다");
    expect(predicates("먹으면")).toContain("먹다");
    expect(predicates("가면")).toContain("가다");
    expect(predicates("앉으세요")).toContain("앉다");
    expect(predicates("가세요")).toContain("가다");
    expect(predicates("먹겠어요")).toContain("먹다");
    expect(predicates("좋지")).toContain("좋다");
    expect(predicates("좋죠")).toContain("좋다");
    expect(predicates("먹었다")).toContain("먹다");
    expect(predicates("먹는다")).toContain("먹다");
    expect(predicates("읽었습니다")).toContain("읽다");
    expect(predicates("가셨어요")).toContain("가다");
  });

  it("하다 動詞：공부했어요 → 공부하다（也給名詞 공부）、감사합니다 → 감사하다", () => {
    const candidates = lemmaCandidates("공부했어요");

    expect(predicates("공부했어요")).toContain("공부하다");
    expect(nouns("공부했어요")).toContain("공부");
    // 하다 動詞排在拆出來的名詞前面
    expect(candidates.findIndex((c) => c.form === "공부하다")).toBeLessThan(candidates.findIndex((c) => c.form === "공부"));
    expect(predicates("감사합니다")).toContain("감사하다");
  });

  it("母音縮寫：가요 → 가다、와요 → 오다、봐요 → 보다、해요／했어요 → 하다、줘요 → 주다、마셔요 → 마시다、돼요 → 되다、보내요 → 보내다", () => {
    expect(predicates("가요")).toContain("가다");
    expect(predicates("와요")).toContain("오다");
    expect(predicates("봐요")).toContain("보다");
    expect(predicates("해요")).toContain("하다");
    expect(predicates("했어요")).toContain("하다");
    expect(predicates("줘요")).toContain("주다");
    expect(predicates("마셔요")).toContain("마시다");
    expect(predicates("기다려요")).toContain("기다리다");
    expect(predicates("돼요")).toContain("되다");
    expect(predicates("보내요")).toContain("보내다");
    expect(predicates("배워요")).toContain("배우다");
    expect(predicates("보여요")).toContain("보이다");
  });

  it("ㅡ 脫落：써요 → 쓰다、바빠요 → 바쁘다、아파요 → 아프다、예뻐요 → 예쁘다", () => {
    expect(predicates("써요")).toContain("쓰다");
    expect(predicates("바빠요")).toContain("바쁘다");
    expect(predicates("아파요")).toContain("아프다");
    expect(predicates("예뻐요")).toContain("예쁘다");
  });

  it("ㅂ 不規則：더워요 → 덥다、추운 → 춥다、어려워요 → 어렵다、도와요 → 돕다", () => {
    expect(predicates("더워요")).toContain("덥다");
    expect(predicates("추운")).toContain("춥다");
    expect(predicates("어려워요")).toContain("어렵다");
    expect(predicates("도와요")).toContain("돕다");
  });

  it("ㄷ 不規則：들어요 → 듣다（也可能是 들다）、걸어요 → 걷다、들으면 → 듣다", () => {
    expect(predicates("들어요")).toEqual(expect.arrayContaining(["듣다", "들다"]));
    expect(predicates("걸어요")).toContain("걷다");
    expect(predicates("들으면")).toContain("듣다");
  });

  it("르 不規則：몰라요 → 모르다、불러요 → 부르다、빨라요 → 빠르다", () => {
    expect(predicates("몰라요")).toContain("모르다");
    expect(predicates("불러요")).toContain("부르다");
    expect(predicates("빨라요")).toContain("빠르다");
  });

  it("ㅎ 不規則：그래요 → 그렇다、빨간 → 빨갛다；ㅅ 不規則：나아요 → 낫다、지어요 → 짓다", () => {
    expect(predicates("그래요")).toContain("그렇다");
    expect(predicates("빨간")).toContain("빨갛다");
    expect(predicates("나아요")).toContain("낫다");
    expect(predicates("지어요")).toContain("짓다");
  });

  it("ㄹ 脫落與冠形詞形：사는 → 살다、만든 → 만들다、압니다 → 알다、먹는 → 먹다、갈 → 가다", () => {
    expect(predicates("사는")).toContain("살다");
    expect(predicates("만든")).toContain("만들다");
    expect(predicates("압니다")).toContain("알다");
    expect(predicates("먹는")).toContain("먹다");
    expect(predicates("갈")).toContain("가다");
  });

  it("用言的候選都以 다 結尾，名詞的候選不加 다；同一個候選只出現一次", () => {
    for (const word of ["먹었어요", "들어요", "공부했어요", "학교에서", "날씨가"]) {
      const candidates = lemmaCandidates(word);
      expect(candidates.filter((c) => c.kind === "predicate").every((c) => c.form.endsWith("다"))).toBe(true);
      const keys = candidates.map((c) => `${c.kind}:${c.form}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
