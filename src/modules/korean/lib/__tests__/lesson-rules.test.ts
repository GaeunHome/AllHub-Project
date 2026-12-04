import { describe, expect, it } from "vitest";
import { answerPractice, buildQuestions, isPassed, isRetry, practiceScore, startPractice, type ListenQuiz, type PronQuiz } from "../lesson-rules";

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
