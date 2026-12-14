import { describe, expect, it } from "vitest";
import { rewardCells } from "../checkin";
import { interpretSign, parseCheckinHome, parseCheckinInfo } from "../responses";

// luna 簽到的欄位依 genshin.py 的 daily 還沒用真實帳號驗證
describe("parseCheckinInfo：今天簽了沒與本月累計", () => {
  it("讀出 is_sign 與 total_sign_day；沒有欄位是 null", () => {
    expect(parseCheckinInfo({ total_sign_day: 13, today: "2026-12-14", is_sign: true, sign_cnt_missed: 1 })).toEqual({ isSigned: true, totalSignDay: 13 });
    expect(parseCheckinInfo(null)).toEqual({ isSigned: null, totalSignDay: null });
  });
});

describe("parseCheckinHome：這個月的簽到獎勵", () => {
  it("每天一格：圖示、名稱與數量；圖示不是 http(s) 網址給 null", () => {
    const home = parseCheckinHome({
      month: 12,
      awards: [
        { icon: "https://act-webstatic.hoyoverse.com/event_static/zzz/polychrome.png", name: "菲林底片", cnt: 20 },
        { icon: "javascript:alert(1)", name: "丁尼", cnt: 4000 },
      ],
    });

    expect(home).toEqual({
      month: 12,
      awards: [
        { name: "菲林底片", icon: "https://act-webstatic.hoyoverse.com/event_static/zzz/polychrome.png", count: 20 },
        { name: "丁尼", icon: null, count: 4000 },
      ],
      missing: [],
    });
  });

  it("沒有 awards_空的並記下欄位路徑", () => {
    expect(parseCheckinHome({ month: 12 })).toEqual({ month: 12, awards: [], missing: ["awards"] });
  });
});

describe("rewardCells：獎勵格的狀態", () => {
  const awards = Array.from({ length: 5 }, (_, i) => ({ name: `獎勵 ${i + 1}`, icon: null, count: i + 1 }));

  it("今天還沒簽：前 N 格已領，第 N+1 格是今天", () => {
    expect(rewardCells(awards, { isSigned: false, totalSignDay: 2 }).map(({ claimed, today }) => [claimed, today])).toEqual([
      [true, false],
      [true, false],
      [false, true],
      [false, false],
      [false, false],
    ]);
  });

  it("今天已經簽過：第 N 格是今天、已經領了", () => {
    expect(rewardCells(awards, { isSigned: true, totalSignDay: 3 }).map(({ claimed, today }) => [claimed, today])).toEqual([
      [true, false],
      [true, false],
      [true, true],
      [false, false],
      [false, false],
    ]);
  });

  it("讀不到簽到狀態_都不標", () => {
    expect(rewardCells(awards, null).every((cell) => !cell.claimed && !cell.today)).toBe(true);
  });
});

describe("interpretSign：簽到的回應", () => {
  it("retcode 0 而且沒有風控_成功；-5003_今天已經簽過", () => {
    expect(interpretSign({ retcode: 0, message: "OK", data: { code: "ok", gt_result: { is_risk: false } } })).toMatchObject({ result: "success" });
    expect(interpretSign({ retcode: -5003, message: "already", data: null })).toMatchObject({ result: "already", message: "今天已經簽到過了" });
  });

  it("HoYoLAB 要求驗證碼（retcode 0 但 is_risk）_失敗；cookie 失效_帶著失效標記", () => {
    expect(interpretSign({ retcode: 0, message: "OK", data: { gt_result: { is_risk: true } } })).toMatchObject({ result: "failed", message: expect.stringContaining("驗證碼") });
    expect(interpretSign({ retcode: -100, message: "Please login", data: null })).toMatchObject({ result: "failed", cookieInvalid: true });
  });
});
