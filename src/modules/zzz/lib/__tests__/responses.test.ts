import { describe, expect, it } from "vitest";
import { cookieFlagOf, interpretResponse, parseGameRoles, parseIndex } from "../responses";

describe("interpretResponse：HoYoLAB 的回應", () => {
  it("retcode 是 0_回傳 data", () => {
    expect(interpretResponse({ retcode: 0, message: "OK", data: { a: 1 } })).toMatchObject({ ok: true, data: { a: 1 } });
  });

  it.each([-100, 10001])("retcode %i_標記 cookie 失效，請重新登入", (retcode) => {
    const result = interpretResponse({ retcode, message: "Please login", data: null });

    expect(result).toMatchObject({ ok: false, retcode, cookieInvalid: true });
    expect(!result.ok && result.message).toContain("重新登入");
  });

  it("資料不公開（10102）_提示到 HoYoLAB 的戰績設定打開，不顯示英文原文", () => {
    const result = interpretResponse({ retcode: 10102, message: "Data is not public for the user" });

    expect(result).toMatchObject({ ok: false, retcode: 10102, cookieInvalid: false });
    expect(!result.ok && result.message).toContain("HoYoLAB → 戰績 → 設定");
    expect(!result.ok && result.message).not.toContain("Data is not public");
  });

  it("其他錯誤帶著代碼與 HoYoLAB 的訊息；格式不對時回失敗，不丟錯", () => {
    expect(interpretResponse({ retcode: 1008, message: "role not found" })).toMatchObject({ ok: false, retcode: 1008, message: expect.stringContaining("1008：role not found") });
    expect(interpretResponse("<html>")).toMatchObject({ ok: false, retcode: null, cookieInvalid: false });
  });
});

describe("parseGameRoles：帳號底下的絕區零角色", () => {
  it("讀出 UID、暱稱、伺服器、伺服器名稱與等級；沒有 UID 或伺服器的略過", () => {
    const roles = parseGameRoles({
      list: [
        { game_biz: "nap_global", region: "prod_gf_sg", game_uid: "1700000001", nickname: "繩匠", level: 50, region_name: "TW, HK, MO" },
        { game_uid: "", region: "prod_gf_us" },
        { nickname: "沒有 UID" },
      ],
    });

    expect(roles).toEqual([{ uid: "1700000001", nickname: "繩匠", region: "prod_gf_sg", regionName: "TW, HK, MO", level: 50 }]);
    expect(parseGameRoles(null)).toEqual([]);
  });
});

// 欄位依 genshin.py 的 ZZZUserStats 與 ZZZStats 還沒用真實帳號驗證
describe("parseIndex：戰績首頁（遊戲頭像與基本統計）", () => {
  const INDEX = {
    stats: { active_days: 120, avatar_num: 18, world_level_name: "繩網信譽 50", cur_period_zone_layer_count: 7, buddy_num: 9, achievement_count: 321 },
    avatar_list: [],
    buddy_list: [],
    cur_head_icon_url: "https://act-webstatic.hoyoverse.com/game_record/zzz/role_square_avatar/1011.png",
  };

  it("讀出頭像、活躍天數、代理人與邦布數、成就數與繩網信譽", () => {
    expect(parseIndex(INDEX)).toEqual({
      avatar: "https://act-webstatic.hoyoverse.com/game_record/zzz/role_square_avatar/1011.png",
      activeDays: 120,
      agents: 18,
      bangboos: 9,
      achievements: 321,
      reputation: "繩網信譽 50",
      missing: [],
    });
  });

  it("讀不到的欄位給 null 並記下欄位路徑（不帶值）；頭像不是 http(s) 網址也算讀不到", () => {
    const result = parseIndex({ stats: { active_days: "12", avatar_num: null }, cur_head_icon_url: "javascript:alert(1)" });

    expect(result).toEqual({
      avatar: null,
      activeDays: 12,
      agents: null,
      bangboos: null,
      achievements: null,
      reputation: null,
      missing: ["cur_head_icon_url", "stats.achievement_count", "stats.avatar_num", "stats.buddy_num", "stats.world_level_name"],
    });
  });

  it("data 不是物件_每個欄位都是 null", () => {
    expect(parseIndex(null)).toMatchObject({ avatar: null, activeDays: null, agents: null, missing: expect.arrayContaining(["cur_head_icon_url", "stats.active_days"]) });
  });
});

describe("cookieFlagOf：讀完之後 cookie 失效標記要改成什麼", () => {
  it("讀得到_清掉；讀到失效_標上；連不上、太頻繁這類看不出 cookie 好壞的失敗_不動（不然換新被拒時會再寄一次通知）", () => {
    expect(cookieFlagOf({ ok: true })).toBe(false);
    expect(cookieFlagOf({ ok: false, cookieInvalid: true })).toBe(true);
    expect(cookieFlagOf({ ok: false, cookieInvalid: false })).toBeNull();
  });
});
