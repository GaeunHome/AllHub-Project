import { describe, expect, it } from "vitest";
import { answerPractice, buildQuestions, isCorrect, isPassed, isRetry, practiceScore, startPractice, type GrammarQuiz, type ListenQuiz, type PronQuiz } from "../lesson-rules";

// 規劃的〈韓文字母 收音與發音規則〉 答錯的題目在這一課最後再出一次 分數是第一次就答對的比例 80 分以上算完成

const answerAll = (count: number, results: boolean[]) => results.reduce(answerPractice, startPractice(count));

describe("練習：答錯的題目排到最後再出一次", () => {
  it("8 題裡第 2、5 題答錯：第一輪做完後剩下第 2、5 題，再答完就結束", () => {
    const firstPass = answerAll(8, [true, false, true, true, false, true, true, true]);

    expect(firstPass.queue).toEqual([1, 4]);
    expect(isRetry(firstPass)).toBe(true);
    expect(answerAll(8, [true, false, true, true, false, true, true, true, true, false]).queue).toEqual([]);
  });

  it("第二次又答錯也不再出第三次，分數只看第一次", () => {
    const done = answerAll(2, [false, true, false]);

    expect(done.queue).toEqual([]);
    expect(practiceScore(done)).toBe(50);
  });
});

describe("分數：第一次就答對的比例，四捨五入", () => {
  it("8 題對 6 題是 75 分，還沒完成；5 題對 4 題是 80 分，算完成", () => {
    const six = answerAll(8, [true, false, true, true, false, true, true, true]);
    const four = answerAll(5, [true, true, false, true, true]);

    expect(practiceScore(six)).toBe(75);
    expect(isPassed(practiceScore(six))).toBe(false);
    expect(practiceScore(four)).toBe(80);
    expect(isPassed(practiceScore(four))).toBe(true);
  });

  it("3 題對 2 題是 67 分（66.7 四捨五入）；全對 100 分", () => {
    expect(practiceScore(answerAll(3, [true, false, true]))).toBe(67);
    expect(practiceScore(answerAll(6, Array(6).fill(true)))).toBe(100);
  });
});

describe("每一輪的題目", () => {
  const listen: ListenQuiz = { kind: "listen", count: 8, tip: "提示", groups: [["가", "카", "까", "하"], ["다", "타", "따", "하"], ["바", "파", "빠", "마"]] };

  it("聽音選字：題數照設定，每題的選項就是同一組的四個字、答案在裡面", () => {
    const questions = buildQuestions(listen);

    expect(questions).toHaveLength(8);
    for (const question of questions) {
      const group = listen.groups.find((g) => [...g].sort().join() === [...question.options].sort().join());
      expect(group).toBeDefined();
      expect(question.options).toContain(question.answer);
      expect(question.say).toBe(question.answer);
    }
  });

  it("聽音選字：同一組出到第二次之前，不會念到一樣的字", () => {
    const questions = buildQuestions({ ...listen, count: 12 });
    const byGroup = new Map<string, string[]>();
    for (const question of questions) {
      const key = [...question.options].sort().join();
      byGroup.set(key, [...(byGroup.get(key) ?? []), question.answer]);
    }

    for (const answers of byGroup.values()) expect(new Set(answers).size).toBe(4);
  });

  it("怎麼念：照寫好的題目出，選項順序打亂但內容一樣", () => {
    const pron: PronQuiz = { kind: "pron", items: [{ ko: "직업", zh: "職業", answer: "지겁", options: ["지겁", "직업", "지컵", "진업"], explain: "說明", src: "krdict:83178" }] };
    const [question] = buildQuestions(pron);

    expect(question).toMatchObject({ kind: "pron", ko: "직업", say: "직업", answer: "지겁" });
    expect([...question.options].sort()).toEqual(["지겁", "지컵", "직업", "진업"].sort());
  });
});

describe("文法課的題目", () => {
  const quiz: GrammarQuiz = {
    kind: "grammar",
    items: [
      { type: "choice", prompt: "「我是學生。」", answer: "저는 학생이에요.", options: ["저는 학생이에요.", "저은 학생이에요.", "저를 학생이에요.", "저는 학생예요."], explain: "說明" },
      { type: "fill", ko: "저는 매일 아침 빵을 ___.", zh: "我每天早上吃麵包。", hint: "먹다", answer: "먹어요", options: ["먹어요", "먹아요", "머거요", "먹해요"], explain: "說明" },
      { type: "order", zh: "我星期天休息。", answer: "저는 일요일에 쉬어요.", chunks: ["저는", "일요일에", "쉬어요."], accept: ["일요일에 저는 쉬어요."], explain: "說明" },
    ],
  };

  it("填空答完可以念整句：空格換成答案", () => {
    const [, fill] = buildQuestions(quiz);

    expect(fill).toMatchObject({ kind: "fill", say: "저는 매일 아침 빵을 먹어요.", hint: "먹다" });
    expect([...fill.options].sort()).toEqual(["먹어요", "먹아요", "머거요", "먹해요"].sort());
  });

  it("排序的詞塊打亂過，不會一開始就是答案或也算對的順序", () => {
    for (let i = 0; i < 20; i++) {
      const order = buildQuestions(quiz)[2];
      expect([...order.options].sort()).toEqual(["쉬어요.", "일요일에", "저는"].sort());
      expect(isCorrect(order, order.options.join(" "))).toBe(false);
    }
  });

  it("亂數每次打亂都剛好排回答案的順序時，出的仍然不是答案或也算對的順序", () => {
    const order = buildQuestions(quiz, () => 0.99)[2];

    expect([...order.options].sort()).toEqual(["쉬어요.", "일요일에", "저는"].sort());
    expect(isCorrect(order, order.options.join(" "))).toBe(false);
  });

  it("也算對的其他順序算答對，其他順序算錯", () => {
    const order = buildQuestions(quiz)[2];

    expect(isCorrect(order, "저는 일요일에 쉬어요.")).toBe(true);
    expect(isCorrect(order, "일요일에 저는 쉬어요.")).toBe(true);
    expect(isCorrect(order, "쉬어요. 저는 일요일에")).toBe(false);
  });
});
