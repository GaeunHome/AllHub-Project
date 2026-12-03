import { describe, expect, it } from "vitest";
import { filterUsers, moduleAccessCount, moduleAccessLabel, nearestExpiryDays, statusTile } from "../admin-view";

const states = (...list: string[]) => list.map((state) => ({ state }));

describe("statusTile：管理頁最上面排程與外部服務的格子（正常數／總數，有問題時變黃或紅）", () => {
  it("都正常_正常數等於總數，綠色", () => {
    expect(statusTile(states("ok", "ok", "ok"))).toEqual({ normal: 3, total: 3, problems: 0, tone: "success" });
  });

  it("還沒有紀錄的跟系統狀態頁一樣不算異常", () => {
    expect(statusTile(states("ok", "none"))).toEqual({ normal: 2, total: 2, problems: 0, tone: "success" });
  });

  it("排程失敗或部分失敗、外部服務異常_扣掉正常數，紅色", () => {
    expect(statusTile(states("failed", "ok", "ok"))).toEqual({ normal: 2, total: 3, problems: 1, tone: "danger" });
    expect(statusTile(states("warning", "ok"))).toMatchObject({ normal: 1, problems: 1, tone: "danger" });
    expect(statusTile(states("problem", "ok", "none"))).toMatchObject({ normal: 2, total: 3, problems: 1, tone: "danger" });
  });

  it("只有太久沒跑（停跑）_黃色；同時有失敗的照紅色", () => {
    expect(statusTile(states("stale", "ok"))).toMatchObject({ normal: 1, problems: 1, tone: "warning" });
    expect(statusTile(states("stale", "failed", "ok"))).toMatchObject({ normal: 1, problems: 2, tone: "danger" });
  });

  it("一個都沒有_0 / 0，不算有問題", () => {
    expect(statusTile([])).toEqual({ normal: 0, total: 0, problems: 0, tone: "success" });
  });
});

describe("nearestExpiryDays：有效邀請的格子寫最近一個幾天後到期（台北的日曆天）", () => {
  // 台北 12/3 10:00
  const NOW = new Date("2026-12-03T02:00:00Z");

  it("挑最早到期的那一個，照台北的日期算差幾天", () => {
    // 台北 12/5 09:00 與 12/10 00:30
    expect(nearestExpiryDays([new Date("2026-12-10T16:30:00Z"), new Date("2026-12-05T01:00:00Z")], NOW)).toBe(2);
  });

  it("今天晚上到期_0；台北過了午夜才到期_1", () => {
    // 台北 12/3 23:00
    expect(nearestExpiryDays([new Date("2026-12-03T15:00:00Z")], NOW)).toBe(0);
    // 台北 12/4 00:30
    expect(nearestExpiryDays([new Date("2026-12-03T16:30:00Z")], NOW)).toBe(1);
  });

  it("沒有有效的邀請_null", () => {
    expect(nearestExpiryDays([], NOW)).toBeNull();
  });
});

describe("moduleAccessCount：使用者表格的「可以用的功能」（例如 6 / 8）", () => {
  const MODULES = ["twitch", "youtube", "starrail", "savings", "weather", "reminders", "travel", "transit"];

  it("八個功能關掉兩個_6 / 8", () => {
    const count = moduleAccessCount("member", ["starrail", "travel"], MODULES);

    expect(count).toEqual({ allowed: 6, total: 8 });
    expect(moduleAccessLabel(count)).toBe("6 / 8");
  });

  it("資料表裡已經不存在的功能不算，不會變成負的或超過總數", () => {
    expect(moduleAccessCount("member", ["starrail", "old-module"], MODULES)).toEqual({ allowed: 7, total: 8 });
  });

  it("全部能用寫「全部」，全部關掉寫「沒有」", () => {
    expect(moduleAccessLabel(moduleAccessCount("member", [], MODULES))).toBe("全部");
    expect(moduleAccessLabel(moduleAccessCount("member", MODULES, MODULES))).toBe("沒有");
  });

  it("站長一律全部能用：就算資料表裡有他的紀錄也一樣", () => {
    expect(moduleAccessCount("owner", ["savings"], MODULES)).toEqual({ allowed: 8, total: 8 });
  });
});

describe("filterUsers：使用者表格的搜尋與篩選（在瀏覽器裡做）", () => {
  const ROWS = [
    { id: "1", username: "alice", nickname: null, role: "owner" as const, disabled: false },
    { id: "2", username: "bob", nickname: "小明", role: "member" as const, disabled: false },
    { id: "3", username: "carol", nickname: null, role: "member" as const, disabled: true },
    { id: "4", username: "Dora", nickname: "阿朵", role: "member" as const, disabled: false },
  ];
  const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

  it("全部_每個人都在，順序不變", () => {
    expect(ids(filterUsers(ROWS, "all", ""))).toEqual(["1", "2", "3", "4"]);
  });

  it("成員_不含站長與已停用的人", () => {
    expect(ids(filterUsers(ROWS, "members", ""))).toEqual(["2", "4"]);
  });

  it("停用_只有已停用的人", () => {
    expect(ids(filterUsers(ROWS, "disabled", ""))).toEqual(["3"]);
  });

  it("搜尋比對暱稱或帳號，不分大小寫、忽略前後空白", () => {
    expect(ids(filterUsers(ROWS, "all", "小明"))).toEqual(["2"]);
    expect(ids(filterUsers(ROWS, "all", " dor "))).toEqual(["4"]);
    expect(ids(filterUsers(ROWS, "all", "BOB"))).toEqual(["2"]);
  });

  it("搜尋跟篩選一起用", () => {
    expect(ids(filterUsers(ROWS, "disabled", "o"))).toEqual(["3"]);
    expect(ids(filterUsers(ROWS, "members", "carol"))).toEqual([]);
  });
});
