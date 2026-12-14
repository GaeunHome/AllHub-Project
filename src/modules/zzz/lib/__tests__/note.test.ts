import { describe, expect, it } from "vitest";
import { batteryAlertAction, batteryFullAt, batteryFullText, batteryThreshold } from "../battery";
import { parseNote, type ZzzNote } from "../responses";

// 欄位依 genshin.py 的 ZZZNotes 還沒用真實帳號驗證
const NOTE_JSON = {
  energy: { progress: { max: 240, current: 182 }, restore: 20_880, day_type: 1, hour: 23, minute: 48 },
  vitality: { max: 400, current: 300 },
  vhs_sale: { sale_state: "SaleStateDoing" },
  card_sign: "CardSignDone",
  bounty_commission: { num: 2, total: 4, refresh_time: 172_800 },
  survey_points: { num: 3000, total: 8000, is_max_level: false },
  weekly_task: { refresh_time: 259_200, cur_point: 800, max_point: 1300 },
};

describe("parseNote：即時便箋", () => {
  it("讀出電量、回滿秒數、今日活躍度、刮刮樂、錄影帶店與每週的項目", () => {
    expect(parseNote(NOTE_JSON)).toEqual({
      battery: 182,
      batteryMax: 240,
      batteryRecoverSeconds: 20_880,
      engagement: 300,
      engagementMax: 400,
      scratchCard: "done",
      videoStore: "open",
      bounty: { done: 2, total: 4, refreshSeconds: 172_800 },
      weekly: { points: 800, max: 1300, refreshSeconds: 259_200 },
      survey: { points: 3000, max: 8000 },
      unknown: [],
      missing: [],
    });
  });

  it("認不得的刮刮樂與錄影帶店狀態_給 null 並記下欄位與值（只有值，給 log 用）", () => {
    const note = parseNote({ ...NOTE_JSON, card_sign: "CardSignMaybe", vhs_sale: { sale_state: "SaleStateNew" } });

    expect(note).toMatchObject({ scratchCard: null, videoStore: null, missing: [] });
    expect(note.unknown).toEqual(["card_sign CardSignMaybe", "vhs_sale.sale_state SaleStateNew"]);
  });

  it.each([
    ["SaleStateNo", "waiting"],
    ["SaleStateDoing", "open"],
    ["SaleStateDone", "settle"],
    ["SaleStateUnknown", null],
  ])("錄影帶店 %s → %s（等待營業、正在營業、待結算；認不得的給 null）", (state, expected) => {
    expect(parseNote({ ...NOTE_JSON, vhs_sale: { sale_state: state } }).videoStore).toBe(expected);
  });

  it("刮刮樂 CardSignNo 是還沒做；認不得的給 null", () => {
    expect(parseNote({ ...NOTE_JSON, card_sign: "CardSignNo" }).scratchCard).toBe("pending");
    expect(parseNote({ ...NOTE_JSON, card_sign: "CardSignMaybe" }).scratchCard).toBeNull();
  });

  it("每週的項目沒有回就是 null、不算少了欄位；電量這類主要欄位讀不到才記下路徑", () => {
    const note = parseNote({ energy: { progress: { max: 240 } } });

    expect(note).toMatchObject({ battery: null, batteryMax: 240, bounty: null, weekly: null, survey: null });
    expect(note.missing).toEqual(["card_sign", "energy.progress.current", "energy.restore", "vhs_sale.sale_state", "vitality.current", "vitality.max"]);
    expect(parseNote(null).missing).toContain("energy.progress.current");
  });
});

const note = (overrides: Partial<ZzzNote> = {}): ZzzNote => ({ ...parseNote(NOTE_JSON), ...overrides });
const at = (iso: string) => new Date(iso);

describe("電量回滿的時間（照台北時間寫今日、明日）", () => {
  // 台北 2026-12-14 20:00
  const NOW = at("2026-12-14T12:00:00Z");

  it("今天之內回滿_今日 HH:MM 回滿", () => {
    const full = batteryFullAt(note({ batteryRecoverSeconds: 3 * 3600 }), NOW, NOW);
    expect(batteryFullText(note(), full, NOW)).toBe("今日 23:00 回滿");
  });

  it("過了台北的午夜才回滿_明日 HH:MM 回滿（從 0 回滿要 24 小時）", () => {
    const full = batteryFullAt(note({ batteryRecoverSeconds: 5 * 3600 + 1800 }), NOW, NOW);
    expect(batteryFullText(note(), full, NOW)).toBe("明日 01:30 回滿");
  });

  it("已經滿了、回滿秒數是 0、或便箋是幾分鐘前查的而且時間已經過了_已全部恢復", () => {
    expect(batteryFullAt(note({ battery: 240, batteryRecoverSeconds: 0 }), NOW, NOW)).toBeNull();
    expect(batteryFullText(note({ battery: 240 }), null, NOW)).toBe("已全部恢復");
    const fetchedAt = at("2026-12-14T11:00:00Z");
    expect(batteryFullAt(note({ batteryRecoverSeconds: 1800 }), fetchedAt, NOW)).toBeNull();
  });

  it("讀不到電量_不寫回滿時間", () => {
    expect(batteryFullText(note({ battery: null, batteryRecoverSeconds: null }), null, NOW)).toBeNull();
  });
});

describe("電量提醒：排程每兩小時一次，兩次之間最久將近三小時", () => {
  it("沒有自訂門檻_預設上限減 20（240 是 220）；自訂的照用", () => {
    expect(batteryThreshold(note(), null)).toBe(220);
    expect(batteryThreshold(note(), 150)).toBe(150);
    expect(batteryThreshold(note({ batteryMax: null }), null)).toBeNull();
  });

  it("每 6 分鐘回 1 點，下一次排程前（30 點內）會到門檻就提醒；同一輪只提醒一次", () => {
    expect(batteryAlertAction(note({ battery: 190 }), null, false)).toBe("alert");
    expect(batteryAlertAction(note({ battery: 189 }), null, false)).toBe("none");
    expect(batteryAlertAction(note({ battery: 230 }), null, true)).toBe("none");
  });

  it("用掉電量、三小時內到不了門檻_重設，下次快滿再提醒", () => {
    expect(batteryAlertAction(note({ battery: 100 }), null, true)).toBe("reset");
  });

  it("自然回復只到上限：門檻設得比上限高等於關掉提醒", () => {
    expect(batteryAlertAction(note({ battery: 240 }), 300, false)).toBe("none");
  });

  it("讀不到電量_什麼都不做", () => {
    expect(batteryAlertAction(note({ battery: null }), null, true)).toBe("none");
  });
});
