import { describe, expect, it } from "vitest";
import { checkWriting, readWriting, readWritingLock, writingForReview } from "@/dev/korean-writing";
import { WRITING_TYPES, countCells, type ChartPrompt, type EssayPrompt, type FillPrompt, type WritingContent } from "../writing-rules";

// 寫作的題目與範文由 AI 寫進 writing.json 不經 build 這裡跑 check 的同一套檢查

const content = readWriting();
const lock = readWritingLock();

describe("TOPIK II 寫作的題目", () => {
  it("格式、空格、範文的字數與文體、簡體字與「·」、id 都通過檢查", () => {
    expect(checkWriting(content, lock)).toEqual([]);
  });

  it("站長選的精簡題庫：51、52 各 6 題，53、54 各 4 題", () => {
    expect(WRITING_TYPES.map((type) => content.prompts.filter((prompt) => prompt.type === type.type).length)).toEqual([6, 6, 4, 4]);
  });

  it("範文照原稿紙算：53 在 200–300 字、54 在 600–700 字", () => {
    for (const prompt of content.prompts) {
      if (prompt.type === 53) expect(countCells(prompt.model)).toBeGreaterThanOrEqual(200);
      if (prompt.type === 53) expect(countCells(prompt.model)).toBeLessThanOrEqual(300);
      if (prompt.type === 54) expect(countCells(prompt.model)).toBeGreaterThanOrEqual(600);
      if (prompt.type === 54) expect(countCells(prompt.model)).toBeLessThanOrEqual(700);
    }
  });
});

const fill: FillPrompt = {
  id: "w51-001",
  type: 51,
  form: "email",
  title: "책 반납",
  titleZh: "還書",
  passage: ["이번 주에 책을 (㉠).", "언제 가면 되는지 (㉡)."],
  zh: ["這週想把書（㉠）。", "什麼時候去比較方便（㉡）。"],
  blanks: { "㉠": { answer: "돌려 드리려고 합니다", also: ["돌려 드리겠습니다"] }, "㉡": { answer: "알려 주시면 좋겠습니다", also: ["알려 주시기 바랍니다"] } },
  note: "請對方做事用 -아/어 주시다",
  words: [
    { ko: "반납", zh: "歸還" },
    { ko: "언제", zh: "什麼時候" },
    { ko: "되다", zh: "可以" },
  ],
};

const MODEL_53 = `${"가".repeat(250)}다.`;
const chart: ChartPrompt = {
  id: "w53-001",
  type: 53,
  topic: "도서관 이용",
  topicZh: "圖書館的使用",
  charts: [{ kind: "line", title: "대출 건수", unit: "만 건", labels: ["2020년", "2024년"], series: [{ name: "종이책", values: [40, 28] }] }],
  zh: "說明",
  model: MODEL_53,
  modelZh: "範文",
  points: ["一", "二", "三"],
  expressions: [
    { ko: "-에서 -(으)로", zh: "從到" },
    { ko: "-에 달하다", zh: "達到" },
    { ko: "-기 때문이다", zh: "因為" },
    { ko: "-(으)ㄹ 것이다", zh: "會" },
  ],
};

const essay: EssayPrompt = {
  id: "w54-001",
  type: 54,
  intro: "설명이다.",
  questions: ["무엇인가?", "어떻게 해야 하는가?"],
  zh: "說明",
  model: [`${"가".repeat(200)}다.`, `${"나".repeat(200)}다.`, `${"다".repeat(200)}다.`].join("\n"),
  modelZh: "一\n二\n三",
  points: ["一", "二", "三"],
  expressions: chart.expressions,
};

const small = (prompts: WritingContent["prompts"]): WritingContent => ({ prompts, retired: [] });
const ids = ["w51-001", "w53-001", "w54-001"];
const check = (prompts: WritingContent["prompts"], lockLines = ids) => checkWriting(small(prompts), lockLines);
const problemsOf = (prompt: WritingContent["prompts"][number]) => check([prompt]).filter((problem) => problem.startsWith(prompt.id));

describe("寫作題目的檢查（node src/dev/korean-content.ts check）", () => {
  it("三種題型都寫對時沒有問題", () => {
    expect(check([fill, chart, essay])).toEqual([]);
  });

  it("每個空格在短文與中文裡都要剛好一個", () => {
    expect(problemsOf({ ...fill, passage: ["이번 주에 책을 (㉠).", "언제 가면 되는지 (㉠)."] })).toEqual(["w51-001：短文的 (㉠) 要剛好一個", "w51-001：短文的 (㉡) 要剛好一個"]);
  });

  it("答案不放句尾的標點，短文裡空格後面已經有了", () => {
    expect(problemsOf({ ...fill, blanks: { ...fill.blanks, "㉠": { answer: "돌려 드리려고 합니다.", also: ["돌려 드리겠습니다"] } } })).toEqual(["w51-001：㉠ 的寫法不放句尾的標點 短文裡空格後面已經有了"]);
  });

  it("中文有簡體字或「·」都擋", () => {
    expect(problemsOf({ ...fill, zh: ["这週想把書（㉠）。", "什麼時候·去（㉡）。"] })).toEqual(["w51-001：第 1 行的中文有簡體字 这（这週想把書（㉠）。）", "w51-001：第 2 行的中文有「·」"]);
  });

  it("53 題的範文少於 200 字或超過 300 字都擋", () => {
    expect(problemsOf({ ...chart, model: `${"가".repeat(150)}다.` })).toEqual(["w53-001：範文 153 字 不在 200–300 字"]);
    expect(problemsOf({ ...chart, model: `${"가".repeat(320)}다.` })).toEqual(["w53-001：範文 323 字 不在 200–300 字"]);
  });

  it("53 與 54 的範文用 -다 的文章體，有 -습니다 或 -아요/어요 都擋", () => {
    expect(problemsOf({ ...chart, model: `${"가".repeat(250)}습니다.` })).toEqual(["w53-001：範文要用 -다 的文章體"]);
    expect(problemsOf({ ...chart, model: `${"가".repeat(250)}어요.` })).toEqual(["w53-001：範文要用 -다 的文章體"]);
  });

  it("圖表每個標籤都要有值", () => {
    expect(problemsOf({ ...chart, charts: [{ ...chart.charts[0], series: [{ name: "종이책", values: [40] }] }] })).toEqual(["w53-001：第 1 張圖表的 종이책 要每個標籤一個不是負數的值"]);
  });

  it("題目要寫進 writing.lock；lock 裡的 id 不見了要標 retired", () => {
    expect(check([fill, chart, essay], ["w51-001", "w53-001"])).toEqual(["w54-001：沒有寫進 writing.lock"]);
    expect(check([fill, chart], ids)).toEqual(["w54-001：在 writing.lock 裡卻不見了 拿掉的題目要標 retired"]);
    expect(checkWriting({ prompts: [fill, chart], retired: ["w54-001"] }, ids)).toEqual([]);
  });

  it("id 的題號要跟 type 一樣", () => {
    expect(problemsOf({ ...fill, id: "w52-001" })).toEqual(["w52-001：沒有寫進 writing.lock", "w52-001：id 的題號跟 type 不一樣"]);
  });
});

describe("給另一個 AI 盲審的檔", () => {
  it("quiz 只有考生作答前看得到的：沒有答案、範文、中文翻譯與重點", () => {
    const quiz = JSON.stringify(writingForReview(small([fill, chart, essay]), "quiz"));

    for (const hidden of ["돌려 드리려고", "還書", "這週想把書", MODEL_53, "範文", "points", "note"]) expect(quiz).not.toContain(hidden);
    expect(quiz).toContain("이번 주에 책을 (㉠).");
    expect(quiz).toContain("대출 건수");
    expect(quiz).toContain("어떻게 해야 하는가?");
  });

  it("content 有答案與範文，不帶盲審紀錄", () => {
    const review = [{ round: 1, date: "2026-12-11", reviewer: "Claude Opus 5.5", scope: "全部", issues: 0, resolution: "沒有要改的" }];
    const data = writingForReview(small([{ ...fill, review }]), "content");

    expect(JSON.stringify(data)).toContain("돌려 드리려고 합니다");
    expect(JSON.stringify(data)).not.toContain("Claude Opus 5.5");
  });
});
