import { describe, expect, it } from "vitest";
import { SIGNAL_CHANNELS, channelIdOf, parseSignalIndex, parseSignalPools, summarizeChannel, type SRankRecord } from "../signals";

// 形狀照調頻統計的真實回應整理 數字欄位多半是字串
const INDEX = {
  cur_ver: "3.3",
  total_gacha_count: "360",
  total_s_count: "5",
  cur_tickets: [
    { ticket_type: "GACHA_TICKET_TYPE_RECHARGE_MONOCHROME", ticket_cnt: "100" },
    { ticket_type: "GACHA_TICKET_TYPE_POLYCHROME", ticket_cnt: "1600" },
    { ticket_type: "GACHA_TICKET_TYPE_ENCRYPTED_MASTER_TAPE", ticket_cnt: "3" },
    { ticket_type: "GACHA_TICKET_TYPE_MASTER_TAPE", ticket_cnt: "0" },
    { ticket_type: "GACHA_TICKET_TYPE_BOOPON", ticket_cnt: "7" },
  ],
  type_stats: [
    { gacha_type: "GACHA_TYPE_CHARACTER_UP", total_count: "300", s_count: "4", up_count: "3", avr_up_count: "100.0", next_s_cur_times: 20, new_s_max_times: 70, has_data_vers: ["3.3", "3.2", "3.1"] },
    { gacha_type: "GACHA_TYPE_PERMANENT", total_count: "60", s_count: "1", up_count: "0", avr_up_count: "60.0", next_s_cur_times: 10, new_s_max_times: 80, has_data_vers: ["3.1"] },
  ],
};

const record = (name: string, count: string, sort: string, isUp: boolean) => ({ item_id: "1", name, icon: `https://cdn/${name}.png`, item_type: "Agent", rarity: "S", count, sort, is_up: isUp, up_tag: "UP_TAG_NONE", record_time: "1792553604" });

describe("channelIdOf：回應裡的卡池類型對到頻段", () => {
  it("確定的兩個字串：獨家頻段與常駐頻段", () => {
    expect(channelIdOf("GACHA_TYPE_CHARACTER_UP")).toBe(2);
    expect(channelIdOf("GACHA_TYPE_PERMANENT")).toBe(1);
  });

  it("其他照關鍵字：重映與迴響先看 RETURN，再看角色、音擎、邦布；認不得回 null", () => {
    expect(channelIdOf("GACHA_TYPE_CHARACTER_RETURN")).toBe(102);
    expect(channelIdOf("GACHA_TYPE_WEAPON_RETURN")).toBe(103);
    expect(channelIdOf("GACHA_TYPE_W_ENGINE_UP")).toBe(3);
    expect(channelIdOf("GACHA_TYPE_BANGBOO")).toBe(5);
    expect(channelIdOf("GACHA_TYPE_SOMETHING_NEW")).toBeNull();
  });
});

describe("parseSignalIndex（調頻統計的首頁）", () => {
  it("字串的數字換成數字；已墊與離保底照官方算好的；加密母帶要先認（它也含 MASTER_TAPE）", () => {
    const index = parseSignalIndex(INDEX);

    expect(index.currentVersion).toBe("3.3");
    expect(index.tickets).toEqual({ encrypted: 3, master: 0, boopon: 7 });
    expect(index.stats).toEqual([
      { channelId: 2, total: 300, sCount: 4, pity: 20, remaining: 70, versions: ["3.3", "3.2", "3.1"] },
      { channelId: 1, total: 60, sCount: 1, pity: 10, remaining: 80, versions: ["3.1"] },
    ]);
    expect(index.unknown).toEqual([]);
    expect(index.missing).toEqual([]);
  });

  it("認不得的卡池類型_略過那一筆，記進 unknown；少了的欄位記路徑", () => {
    const index = parseSignalIndex({ ...INDEX, cur_tickets: undefined, type_stats: [{ gacha_type: "GACHA_TYPE_SOMETHING_NEW", total_count: "5" }, { gacha_type: "GACHA_TYPE_PERMANENT", s_count: "1" }] });

    expect(index.stats).toEqual([]);
    expect(index.unknown).toEqual(["GACHA_TYPE_SOMETHING_NEW"]);
    expect(index.tickets).toEqual({ encrypted: null, master: null, boopon: null });
    expect(index.missing).toEqual(expect.arrayContaining(["cur_tickets", "type_stats[].total_count", "type_stats[].next_s_cur_times"]));
  });
});

describe("parseSignalPools（每期或每個版本的 S 級）", () => {
  it("每筆帶著所在的版本；count 是花了幾抽、sort 是這個頻段的第幾抽", () => {
    const pools = parseSignalPools({ list: [{ version: "3.1", start_ts: 0, end_ts: 0, cur_item_list: [], cur_records: [record("耀嘉音", "30", "204", true), record("柏妮思", "18", "174", false)] }] });

    expect(pools.records).toEqual([
      { name: "耀嘉音", icon: "https://cdn/耀嘉音.png", pulls: 30, isUp: true, order: 204, version: "3.1" },
      { name: "柏妮思", icon: "https://cdn/柏妮思.png", pulls: 18, isUp: false, order: 174, version: "3.1" },
    ]);
    expect(pools.missing).toEqual([]);
  });

  it("那個版本沒出 S（常駐目前版本回空清單）_沒有紀錄；少了名稱或抽數的一筆略過", () => {
    expect(parseSignalPools({ list: [] }).records).toEqual([]);
    const pools = parseSignalPools({ list: [{ version: "3.3", cur_records: [{ count: "50", sort: "9", is_up: true }, record("艾蓮", "62", "62", true)] }] });

    expect(pools.records.map((row) => row.name)).toEqual(["艾蓮"]);
    expect(pools.missing).toContain("list[].cur_records[].name");
  });
});

describe("summarizeChannel（一個頻段的摘要）", () => {
  const exclusive = SIGNAL_CHANNELS.find((channel) => channel.id === 2)!;
  const standard = SIGNAL_CHANNELS.find((channel) => channel.id === 1)!;
  const row = (name: string, pulls: number, order: number, isUp: boolean | null, version = "3.2"): SRankRecord => ({ name, icon: null, pulls, isUp, order, version });

  it("S 照 sort 新到舊（各版本的回應順序不一定）；獨家頻段沒抽到 UP 的標歪", () => {
    const summary = summarizeChannel(exclusive, { channelId: 2, total: 150, sCount: 2, pity: 20, remaining: 70, versions: ["3.2"] }, [row("柏妮思", 50, 50, false), row("艾蓮", 80, 130, true, "3.3")]);

    expect(summary.sRanks).toEqual([
      { name: "艾蓮", icon: null, pulls: 80, lost: false, version: "3.3" },
      { name: "柏妮思", icon: null, pulls: 50, lost: true, version: "3.2" },
    ]);
    expect(summary).toMatchObject({ pity: 20, remaining: 70, sCount: 2, unlisted: 0 });
  });

  it("平均用官方的總抽數算：（總抽數 − 已墊）÷ S 數，150 抽、已墊 20、2 個 S 是 65 抽", () => {
    expect(summarizeChannel(exclusive, { channelId: 2, total: 150, sCount: 2, pity: 20, remaining: 70, versions: [] }, []).average).toBe(65);
    expect(summarizeChannel(exclusive, { channelId: 2, total: 20, sCount: 0, pity: 20, remaining: 70, versions: [] }, []).average).toBeNull();
  });

  it("常駐目前版本的 S 沒有端點回：官方說 2 個、列得出 1 個_unlisted 是 1，常駐不標歪", () => {
    const summary = summarizeChannel(standard, { channelId: 1, total: 120, sCount: 2, pity: 0, remaining: 90, versions: ["3.3", "3.1"] }, [row("貓又", 70, 70, false, "3.1")]);

    expect(summary.unlisted).toBe(1);
    expect(summary.sRanks[0].lost).toBe(false);
  });

  it("官方沒給離保底_照保底減已墊，不會是負的", () => {
    expect(summarizeChannel(exclusive, { channelId: 2, total: 95, sCount: 0, pity: 95, remaining: null, versions: [] }, []).remaining).toBe(0);
  });
});
