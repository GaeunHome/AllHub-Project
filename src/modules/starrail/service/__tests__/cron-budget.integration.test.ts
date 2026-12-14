import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cronViews } from "@/core/admin/status-view";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { mocksOf } from "@/dev/test-helpers";
import type { GameRole } from "../../lib/responses";
import { starrailCheckinLogs } from "../../data/schema";
import { dailyNote, hoyolab, ok, role } from "../../dev/fixtures";

// 每小時的開拓力與每天的簽到逐一帳號問 HoYoLAB 每個請求最多等 15 秒
// 帳號一多或 HoYoLAB 變慢 撞到 Vercel 的 300 秒上限被砍掉時連排程狀態都記不到

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("@/core/notify", { spy: true });

stubCoreEnv();

const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { linkAccount } = await import("../link");
const { checkStaminaAll } = await import("../stamina");
const { checkinAll } = await import("../checkin");

// 台北週三中午 不是每日實訓 每週內容或終局挑戰的提醒時段
const NOON = new Date("2026-10-21T04:00:00Z");
/** 已經過了這麼久還開始新的帳號 便箋 換新 重讀 活動日曆各等滿 15 秒就會超過 300 秒 */
const TOO_LATE_MS = 250_000;

const getDb = setupTestDb();
let me: string;
let other: string;

/** 每個 HoYoLAB 帳號用自己的 ltuid 當 cookie 的值 送出的請求看得出是哪個帳號 */
async function linkFor(userId: string, roles: GameRole[], ltuid: string) {
  hoyolab.fetchGameRoles.mockResolvedValue(ok(roles));
  await linkAccount(userId, `ltoken_v2=v2_${ltuid}; ltuid_v2=${ltuid}`, "all");
}
const ltuidOf = (cookie: string) => /ltuid_v2=(\d+)/.exec(cookie)![1];
const uidAt = (i: number) => String(900000010 + i);

/** n 個 HoYoLAB 帳號 每個一個角色 一半是別人的 */
async function linkMany(n: number) {
  for (let i = 0; i < n; i++) await linkFor(i % 2 === 0 ? me : other, [role({ uid: uidAt(i), nickname: `角色${i}` })], String(50 + i));
}

/** 記下同時有幾個請求還沒回來 全部的與每個 HoYoLAB 帳號的 */
function trackInFlight() {
  const now = new Map<string, number>();
  let total = 0;
  const peak = { total: 0, sameAccount: 0 };
  const around = async <T>(cookie: string, answer: () => T): Promise<T> => {
    const key = ltuidOf(cookie);
    now.set(key, (now.get(key) ?? 0) + 1);
    total++;
    peak.total = Math.max(peak.total, total);
    peak.sameAccount = Math.max(peak.sameAccount, now.get(key)!);
    await new Promise((resolve) => setTimeout(resolve, 20));
    now.set(key, now.get(key)! - 1);
    total--;
    return answer();
  };
  return { peak, around };
}

const statusOf = (task: string, summary: string) => cronViews([task], [{ task, lastRunAt: NOON, durationMs: 1000, ok: true, summary }])[0].state;

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  notify.mockReset().mockResolvedValue(undefined);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOON);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("開拓力排程（starrail:stamina）：不同的 HoYoLAB 帳號同時查，有時間上限", () => {
  it("不同的 HoYoLAB 帳號同時查幾個（3～4 個），同一個 HoYoLAB 帳號的角色仍依序查", async () => {
    await linkMany(6);
    await linkFor(me, [role({ uid: "800000001", nickname: "大號" }), role({ uid: "800000002", nickname: "小號", region: "prod_official_asia" })], "41");
    const { peak, around } = trackInFlight();
    hoyolab.fetchDailyNote.mockImplementation((cookie: string) => around(cookie, () => ok(dailyNote())));

    expect(await checkStaminaAll(NOON)).toBe("查詢 8 個帳號");

    expect(hoyolab.fetchDailyNote).toHaveBeenCalledTimes(8);
    expect(peak.total).toBeGreaterThanOrEqual(3);
    expect(peak.total).toBeLessThanOrEqual(4);
    expect(peak.sameAccount).toBe(1);
  });

  it("時間快到了就不開始查新的帳號，已經開始的照常做完；摘要寫出剩幾個，系統狀態頁標成要注意；剩下的下一輪照常查", async () => {
    await linkMany(8);
    let first = true;
    hoyolab.fetchDailyNote.mockImplementation(async () => {
      // 第一個請求回來時 HoYoLAB 已經慢到過了 250 秒
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (first) vi.setSystemTime(Date.now() + TOO_LATE_MS);
      first = false;
      return ok(dailyNote({ stamina: 290 }));
    });

    const summary = await checkStaminaAll(NOON);

    const checked = hoyolab.fetchDailyNote.mock.calls.length;
    expect(checked).toBeLessThan(8);
    expect(summary).toContain(`查詢 ${checked} 個帳號`);
    expect(summary).toContain(`剩 ${8 - checked} 個`);
    expect(statusOf("starrail:stamina", summary)).toBe("warning");
    // 已經開始的帳號照常認領開拓力提醒並通知
    expect(notify).toHaveBeenCalledTimes(checked);

    hoyolab.fetchDailyNote.mockClear();
    hoyolab.fetchDailyNote.mockResolvedValue(ok(dailyNote({ stamina: 290 })));
    expect(await checkStaminaAll(NOON)).toBe("查詢 8 個帳號");
    expect(statusOf("starrail:stamina", "查詢 8 個帳號")).toBe("ok");
    // 上一輪通知過的不重複通知 沒輪到的這一輪才通知
    expect(notify).toHaveBeenCalledTimes(8);
  });
});

describe("簽到排程（starrail:checkin）：不同的 HoYoLAB 帳號同時簽到，有時間上限", () => {
  const signedIn = { result: "success", message: "簽到成功", cookieInvalid: false, retcode: 0 };

  it("不同的 HoYoLAB 帳號同時簽到幾個（3～4 個）；同一個 HoYoLAB 帳號的角色只簽到一次，通知照角色的順序列出", async () => {
    await linkMany(6);
    await linkFor(me, [role({ uid: "800000001", nickname: "大號" }), role({ uid: "800000002", nickname: "小號", region: "prod_official_asia" })], "41");
    const { peak, around } = trackInFlight();
    hoyolab.fetchCheckinInfo.mockImplementation((cookie: string) => around(cookie, () => ok({ isSigned: false, totalSignDay: 3 })));
    hoyolab.signIn.mockImplementation((cookie: string) => around(cookie, () => signedIn));

    expect(await checkinAll()).toBe("處理 7 個 HoYoLAB 帳號");

    expect(hoyolab.signIn).toHaveBeenCalledTimes(7);
    expect(peak.total).toBeGreaterThanOrEqual(3);
    expect(peak.total).toBeLessThanOrEqual(4);
    expect(peak.sameAccount).toBe(1);
    const mine = notify.mock.calls.map(([input]) => input).find((input) => input.recipients[0] === me && input.body.includes("大號"));
    expect(mine?.body).toBe(["角色0：簽到成功", "角色2：簽到成功", "角色4：簽到成功", "大號：簽到成功", "小號：簽到成功"].join("\n"));
  });

  it("時間快到了就不開始新的 HoYoLAB 帳號，已經開始的照常簽完；摘要寫出剩幾個，系統狀態頁標成要注意", async () => {
    await linkMany(8);
    let first = true;
    hoyolab.fetchCheckinInfo.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (first) vi.setSystemTime(Date.now() + TOO_LATE_MS);
      first = false;
      return ok({ isSigned: false, totalSignDay: 3 });
    });
    hoyolab.signIn.mockResolvedValue(signedIn);

    const summary = await checkinAll();

    const signed = hoyolab.signIn.mock.calls.length;
    expect(signed).toBeLessThan(8);
    expect(await getDb().select().from(starrailCheckinLogs)).toHaveLength(signed);
    expect(summary).toContain(`處理 ${signed} 個 HoYoLAB 帳號`);
    expect(summary).toContain(`剩 ${8 - signed} 個`);
    expect(statusOf("starrail:checkin", summary)).toBe("warning");
    // 沒輪到的角色不寫進擁有者的通知
    const bodies = notify.mock.calls.map(([input]) => input.body).join("\n");
    expect(bodies.split("\n")).toHaveLength(signed);
  });
});

describe("同一次呼叫的時間上限：前面的排程用掉時間，後面的只剩下剩的", () => {
  const signedIn = { result: "success", message: "簽到成功", cookieInvalid: false, retcode: 0 };
  /** 每個請求要 20 秒 8 個帳號合計 160 秒 自己的 180 秒內都輪得到 */
  const slowly = <T>(answer: T) => async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    vi.setSystemTime(Date.now() + 20_000);
    return answer;
  };

  it("開拓力：這次呼叫只剩 10 秒時，過了就不開始新的帳號（比自己的 180 秒早），摘要寫出剩幾個", async () => {
    await linkMany(8);
    hoyolab.fetchDailyNote.mockImplementation(slowly(ok(dailyNote())));

    const summary = await checkStaminaAll(NOON, { deadline: Date.now() + 10_000 });

    const checked = hoyolab.fetchDailyNote.mock.calls.length;
    expect(checked).toBeLessThan(8);
    expect(summary).toContain(`剩 ${8 - checked} 個`);
    expect(statusOf("starrail:stamina", summary)).toBe("warning");
  });

  it("開拓力：這次呼叫的時間已經用完，一個帳號都不問，全部留給下一輪", async () => {
    await linkMany(3);

    const summary = await checkStaminaAll(NOON, { deadline: Date.now() - 1 });

    expect(hoyolab.fetchDailyNote).not.toHaveBeenCalled();
    expect(summary).toContain("剩 3 個");
  });

  it("開拓力：這次呼叫的上限比自己的晚時，照舊是自己的 180 秒；沒帶上限時跟以前一樣", async () => {
    await linkMany(8);
    hoyolab.fetchDailyNote.mockImplementation(slowly(ok(dailyNote())));

    expect(await checkStaminaAll(NOON, { deadline: Date.now() + 3_600_000 })).toBe("查詢 8 個帳號");
    vi.setSystemTime(NOON);
    expect(await checkStaminaAll(NOON)).toBe("查詢 8 個帳號");
  });

  it("簽到：這次呼叫只剩 10 秒時，過了就不開始新的 HoYoLAB 帳號，摘要寫出剩幾個", async () => {
    await linkMany(8);
    hoyolab.fetchCheckinInfo.mockImplementation(slowly(ok({ isSigned: false, totalSignDay: 3 })));
    hoyolab.signIn.mockResolvedValue(signedIn);

    const summary = await checkinAll({ deadline: Date.now() + 10_000 });

    const signed = hoyolab.signIn.mock.calls.length;
    expect(signed).toBeLessThan(8);
    expect(summary).toContain(`剩 ${8 - signed} 個`);
    expect(statusOf("starrail:checkin", summary)).toBe("warning");
  });

  it("簽到：這次呼叫的上限比自己的晚時，照舊是自己的 180 秒", async () => {
    await linkMany(8);
    hoyolab.fetchCheckinInfo.mockImplementation(slowly(ok({ isSigned: false, totalSignDay: 3 })));
    hoyolab.signIn.mockResolvedValue(signedIn);

    expect(await checkinAll({ deadline: Date.now() + 3_600_000 })).toBe("處理 8 個 HoYoLAB 帳號");
  });
});
