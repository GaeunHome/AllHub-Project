import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/core/crypto";
import { coreUsers } from "@/core/db/schema";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { mocksOf } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("@/core/notify", { spy: true });
vi.mock("@/core/status", { spy: true });

stubCoreEnv();

const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { reportService } = mocksOf(await import("@/core/status"), "reportService");
const { checkinAccount, checkinAll } = await import("../checkin");

const getDb = setupTestDb();
let me: string;
let other: string;
const SIGNED = { result: "success", message: "簽到成功", cookieInvalid: false, retcode: 0 };

async function insertAccount(userId: string, uid: string, ltuid: string, cookie = COOKIE) {
  const [row] = await getDb().insert(zzzAccounts).values({ userId, ltuid, uid, region: "prod_gf_sg", nickname: `繩匠 ${uid.slice(-1)}`, cookieEncrypted: encryptSecret(cookie) }).returning();
  return row;
}
const row = async (id: number) => (await getDb().select().from(zzzAccounts).where(eq(zzzAccounts.id, id)))[0];

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  notify.mockReset().mockResolvedValue(undefined);
  reportService.mockReset().mockResolvedValue(undefined);
  hoyolab.fetchCheckinInfo.mockResolvedValue(ok({ isSigned: false, totalSignDay: 3 }));
  hoyolab.signIn.mockResolvedValue(SIGNED);
});

describe("zzz:checkin：每日簽到", () => {
  it("同一個人同一個 HoYoLAB 帳號的兩個角色_只簽一次；擁有者收到一則，列出自己的角色，連到簽到頁", async () => {
    await insertAccount(me, "1700000001", "42");
    await insertAccount(me, "1000000002", "42");

    expect(await checkinAll()).toBe("處理 1 個 HoYoLAB 帳號");

    expect(hoyolab.signIn).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledOnce();
    const notice = notify.mock.calls[0][0];
    expect(notice).toMatchObject({ recipients: [me], module: "zzz", kind: "checkin", title: "絕區零簽到完成" });
    expect(String(notice.url)).toContain("act_id=e202406031448091");
    expect(String(notice.body).split("\n")).toHaveLength(2);
    expect(reportService).toHaveBeenCalledWith("zzz:checkin", null);
  });

  it("每個擁有者只收到自己的結果；別人填了同一個 ltuid 也各簽各的", async () => {
    await insertAccount(me, "1700000001", "42");
    await insertAccount(other, "1700000002", "42");

    await checkinAll();

    expect(hoyolab.signIn).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls.map(([notice]) => notice.recipients)).toEqual([[me], [other]]);
  });

  it("今天都簽過了_不簽也不通知", async () => {
    await insertAccount(me, "1700000001", "42");
    hoyolab.fetchCheckinInfo.mockResolvedValue(ok({ isSigned: true, totalSignDay: 4 }));

    await checkinAll();

    expect(hoyolab.signIn).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("簽到被要求驗證碼_回報系統狀態、通知標題寫有失敗；cookie 失效_標記失效但不算服務有問題", async () => {
    const account = await insertAccount(me, "1700000001", "42");
    hoyolab.signIn.mockResolvedValueOnce({ result: "failed", message: "HoYoLAB 要求驗證碼", cookieInvalid: false, retcode: 0 });
    await checkinAll();
    expect(reportService).toHaveBeenCalledWith("zzz:checkin", "HoYoLAB 要求驗證碼");
    expect(notify.mock.calls[0][0].title).toBe("絕區零簽到：有失敗");

    reportService.mockClear();
    hoyolab.fetchCheckinInfo.mockResolvedValue({ ok: false, retcode: -100, message: "cookie 已失效", cookieInvalid: true });
    hoyolab.signIn.mockResolvedValue({ result: "failed", message: "cookie 已失效", cookieInvalid: true, retcode: -100 });
    await checkinAll();
    expect((await row(account.id)).cookieInvalid).toBe(true);
    expect(reportService).not.toHaveBeenCalled();
  });

  it("停用的人_不替他簽到", async () => {
    await insertAccount(me, "1700000001", "42");
    await getDb().update(coreUsers).set({ disabledAt: new Date() }).where(eq(coreUsers.id, me));

    expect(await checkinAll()).toBe("沒有連結的帳號");
    expect(hoyolab.signIn).not.toHaveBeenCalled();
  });
});

describe("checkinAccount：頁面上的立即簽到", () => {
  it("自己的帳號_照常簽到；別人的帳號 id_當作不存在，不呼叫 HoYoLAB", async () => {
    const account = await insertAccount(me, "1700000001", "42");

    expect(await checkinAccount(other, account.id)).toEqual({ ok: false, error: "找不到這個帳號", accountChanged: false });
    expect(hoyolab.fetchCheckinInfo).not.toHaveBeenCalled();
    expect(await checkinAccount(me, account.id)).toMatchObject({ ok: true, message: "簽到成功" });
  });

  it("回報帳號有沒有改（cookie 失效標記改了才讓帳號的快取失效）", async () => {
    const account = await insertAccount(me, "1700000001", "42");
    expect(await checkinAccount(me, account.id)).toMatchObject({ accountChanged: false });

    hoyolab.fetchCheckinInfo.mockResolvedValue({ ok: false, retcode: -100, message: "cookie 已失效", cookieInvalid: true });
    hoyolab.signIn.mockResolvedValue({ result: "failed", message: "cookie 已失效", cookieInvalid: true, retcode: -100 });
    expect(await checkinAccount(me, account.id)).toMatchObject({ ok: false, accountChanged: true });
  });
});
