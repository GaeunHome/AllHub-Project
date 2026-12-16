import { describe, expect, it } from "vitest";
import { SIGNAL_CHANNELS, summarizeChannel, type ChannelSummary } from "../../lib/signals";
import { groupByVersion, lostCount, nearPity, pickChannel, shownChannels } from "../signals-view";

const summary = (id: number, total = 0, pity = 0, records: { name: string; pulls: number; order: number; isUp: boolean; version: string }[] = []): ChannelSummary => {
  const channel = SIGNAL_CHANNELS.find((row) => row.id === id)!;
  return summarizeChannel(channel, { channelId: channel.id, total, sCount: records.length, pity, remaining: null, versions: [] }, records.map((row) => ({ ...row, icon: null })));
};
const ALL = SIGNAL_CHANNELS.map((channel) => summary(channel.id));

describe("要列哪些頻段", () => {
  it("獨家、音擎、邦布、常駐一直在；重映與迴響沒抽過就不佔位置", () => {
    expect(shownChannels(ALL).map((row) => row.channel.label)).toEqual(["獨家頻段", "音擎頻段", "邦布頻段", "常駐頻段"]);
    expect(shownChannels([...ALL.slice(0, 4), summary(102, 30, 30), summary(103)]).map((row) => row.channel.id)).toEqual([2, 3, 5, 1, 102]);
  });

  it("?channel= 選頻段；沒指定或認不得時看第一個抽過的，都沒抽過看獨家頻段", () => {
    const rows = [summary(2), summary(3, 40, 40), summary(5), summary(1, 10, 10), summary(102), summary(103)];

    expect(pickChannel(rows, "1").channel.id).toBe(1);
    expect(pickChannel(rows, undefined).channel.id).toBe(3);
    expect(pickChannel(rows, "999").channel.id).toBe(3);
    expect(pickChannel(ALL, undefined).channel.id).toBe(2);
  });
});

describe("保底與歪", () => {
  it("到保底的八成（獨家 72 抽、音擎 64 抽）提醒快到了", () => {
    expect(nearPity(summary(2, 72, 72))).toBe(true);
    expect(nearPity(summary(2, 71, 71))).toBe(false);
    expect(nearPity(summary(3, 64, 64))).toBe(true);
  });

  it("歪了幾次只算有 UP 的頻段", () => {
    const lost = summary(2, 200, 10, [
      { name: "艾蓮", pulls: 80, order: 190, isUp: true, version: "3.3" },
      { name: "貓又", pulls: 60, order: 110, isUp: false, version: "3.2" },
    ]);

    expect(lostCount(lost)).toBe(1);
    expect(lostCount(summary(1, 70, 0, [{ name: "貓又", pulls: 70, order: 70, isUp: false, version: "3.2" }]))).toBe(0);
  });
});

describe("依版本分段", () => {
  it("照新到舊的順序，同一個版本的放在一起", () => {
    const row = summary(2, 300, 0, [
      { name: "葉瞬光", pulls: 70, order: 300, isUp: true, version: "3.3" },
      { name: "艾蓮", pulls: 80, order: 230, isUp: true, version: "3.3" },
      { name: "貓又", pulls: 60, order: 150, isUp: false, version: "3.1" },
    ]);

    expect(groupByVersion(row.sRanks).map(({ version, ranks }) => [version, ranks.map((rank) => rank.name)])).toEqual([
      ["3.3", ["葉瞬光", "艾蓮"]],
      ["3.1", ["貓又"]],
    ]);
  });
});
