import { describe, expect, it } from "vitest";
import { zzzNote } from "../../dev/fixtures";
import { noteItems } from "../note-view";

describe("noteItems：即時便箋的清單（左邊項目、右邊狀態）", () => {
  it("今日活躍度 x/400、刮刮樂、錄影帶店、懸賞委託與倒數、麗都週記、調查點數；做完的是 done、還要做的是 pending", () => {
    expect(noteItems(zzzNote())).toEqual([
      { label: "今日活躍度", value: "300/400", state: "pending" },
      { label: "刮刮樂", value: "未完成", state: "pending" },
      { label: "錄影帶店經營", value: "正在營業", state: "done" },
      { label: "懸賞委託", value: "2/4", detail: "剩 2 天重置", state: "pending" },
      { label: "麗都週記積分", value: "800/1300", detail: "剩 3 天重置", state: "pending" },
      { label: "調查點數", value: "3000/8000", state: "pending" },
    ]);
  });

  it("滿了或做完_done；錄影帶店等待營業與待結算都要去處理", () => {
    const items = noteItems(zzzNote({ engagement: 400, scratchCard: "done", videoStore: "settle", bounty: { done: 4, total: 4, refreshSeconds: 3600 } }));

    expect(items.slice(0, 4)).toEqual([
      { label: "今日活躍度", value: "400/400", state: "done" },
      { label: "刮刮樂", value: "已完成", state: "done" },
      { label: "錄影帶店經營", value: "待結算", state: "pending" },
      { label: "懸賞委託", value: "4/4", detail: "剩 1 小時重置", state: "done" },
    ]);
    expect(noteItems(zzzNote({ videoStore: "waiting" }))[2]).toEqual({ label: "錄影帶店經營", value: "等待營業", state: "pending" });
  });

  it("API 沒回的每週項目不列；讀不到的狀態寫一條線、不標顏色", () => {
    const items = noteItems(zzzNote({ bounty: null, weekly: null, survey: null, scratchCard: null, engagement: null }));

    expect(items.map((item) => item.label)).toEqual(["今日活躍度", "刮刮樂", "錄影帶店經營"]);
    expect(items[0]).toEqual({ label: "今日活躍度", value: "—", state: null });
    expect(items[1]).toEqual({ label: "刮刮樂", value: "—", state: null });
  });
});
