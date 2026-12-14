import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/core/crypto";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { mocksOf } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok, zzzNote } from "../../dev/fixtures";

// 每個 UTC 小時那一支的排程共用同一次呼叫的時間上限 前面的用掉時間 後面的只剩下剩的
// 過了上限就不開始新的帳號 留給下一次

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("../../lib/codes", { spy: true });
vi.mock("@/core/notify", { spy: true });
vi.mock("@/core/status", { spy: true });

stubCoreEnv();

const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { reportService } = mocksOf(await import("@/core/status"), "reportService");
const { fetchActiveCodes } = mocksOf(await import("../../lib/codes"), "fetchActiveCodes");
const { checkBatteryAll } = await import("../battery");
const { checkinAll } = await import("../checkin");
const { autoRedeemAll } = await import("../auto-redeem");

const getDb = setupTestDb();
let me: string;
let other: string;
const NOW = new Date("2026-12-14T04:30:00Z");
const used = () => ({ deadline: Date.now() - 1 });

async function insertAccount(userId: string, uid: string, extra: Partial<typeof zzzAccounts.$inferInsert> = {}) {
  await getDb()
    .insert(zzzAccounts)
    .values({ userId, ltuid: uid.slice(-2), uid, region: "prod_gf_sg", nickname: `繩匠 ${uid.slice(-1)}`, cookieEncrypted: encryptSecret(COOKIE), ...extra });
}

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  notify.mockReset().mockResolvedValue(undefined);
  reportService.mockReset().mockResolvedValue(undefined);
  fetchActiveCodes.mockReset().mockResolvedValue([{ code: "GIFTZZZ2026", rewards: "菲林 x60" }]);
  hoyolab.fetchNote.mockResolvedValue(ok(zzzNote({ battery: 200 })));
  await insertAccount(me, "1700000001", { autoRedeem: true });
  await insertAccount(other, "1700000002", { autoRedeem: true });
});

describe("同一次呼叫的時間已經用完", () => {
  it("電量提醒_一個帳號都不問，摘要寫出剩幾個，留給下一輪", async () => {
    const summary = await checkBatteryAll(NOW, used());

    expect(hoyolab.fetchNote).not.toHaveBeenCalled();
    expect(summary).toContain("剩 2 個");
  });

  it("每日簽到_一個 HoYoLAB 帳號都不簽", async () => {
    await checkinAll(used());

    expect(hoyolab.signIn).not.toHaveBeenCalled();
    expect(hoyolab.fetchCheckinInfo).not.toHaveBeenCalled();
  });

  it("自動兌換_不讀兌換碼清單、不換新 cookie，明天再試", async () => {
    expect(await autoRedeemAll(undefined, used())).toBe("超過時間，今天沒有兌換，明天再試");
    expect(fetchActiveCodes).not.toHaveBeenCalled();
  });
});

describe("這次呼叫的上限比自己的晚，或沒帶上限", () => {
  it("電量提醒照舊查完全部的帳號", async () => {
    expect(await checkBatteryAll(NOW, { deadline: Date.now() + 3_600_000 })).toBe("查詢 2 個帳號");
    expect(await checkBatteryAll(NOW)).toBe("查詢 2 個帳號");
  });
});
