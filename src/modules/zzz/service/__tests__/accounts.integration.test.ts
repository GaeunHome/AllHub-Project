import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/core/crypto";
import { coreUsers } from "@/core/db/schema";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { expiredTags } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok, role } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);

stubCoreEnv();

const accounts = await import("../accounts");
const link = await import("../link");

const SG = role({ regionName: "TW, HK, MO" });
const US = role({ uid: "1000000002", nickname: "小號", region: "prod_gf_us", regionName: "America", level: 12 });

const getDb = setupTestDb();
let me: string;
let other: string;

const rows = () => getDb().select().from(zzzAccounts);
const uids = async () => (await rows()).map((r) => r.uid).sort();

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  for (const fn of Object.values(hoyolab)) fn.mockReset();
  hoyolab.fetchGameRoles.mockResolvedValue(ok([SG, US]));
});

describe("linkAccount：用 cookie 查出絕區零的角色再連結", () => {
  it("ask_有好幾個角色_回傳可以選的清單（伺服器中文名稱、預設勾最高等級），還沒寫入", async () => {
    expect(await link.linkAccount(me, COOKIE, "ask")).toEqual({
      ok: false,
      roles: [
        { uid: "1700000001", nickname: "繩匠", server: "台港澳服", level: 50, selected: true },
        { uid: "1000000002", nickname: "小號", server: "美服", level: 12, selected: false },
      ],
    });
    expect(await uids()).toEqual([]);
  });

  it("只有一個角色_直接連結；每個角色各存一列、cookie 只存密文、重貼不重複", async () => {
    hoyolab.fetchGameRoles.mockResolvedValue(ok([SG]));
    expect(await link.linkAccount(me, COOKIE, "ask")).toMatchObject({ ok: true, message: expect.stringContaining("台港澳服") });

    hoyolab.fetchGameRoles.mockResolvedValue(ok([SG, US]));
    await link.linkAccount(me, COOKIE, "all");
    await link.linkAccount(me, COOKIE, "all");

    expect(await uids()).toEqual(["1000000002", "1700000001"]);
    expect((await rows()).every((r) => !r.cookieEncrypted.includes("v2_secret") && r.userId === me)).toBe(true);
  });

  it("只連結選到的 UID；選到的不在這個 HoYoLAB 帳號底下（表單被改過）或沒選_不寫入", async () => {
    expect(await link.linkAccount(me, COOKIE, ["1000000002"])).toMatchObject({ ok: true });
    expect(await uids()).toEqual(["1000000002"]);

    expect(await link.linkAccount(me, COOKIE, ["123456789"])).toEqual({ ok: false, error: "請至少選一個要連結的帳號" });
    expect(await link.linkAccount(me, COOKIE, [])).toEqual({ ok: false, error: "請至少選一個要連結的帳號" });
    expect(await uids()).toEqual(["1000000002"]);
  });

  it("回傳剛連結的帳號 id（頁面導向它）：一定是自己那一列", async () => {
    const result = await link.linkAccount(me, COOKIE, ["1700000001"]);
    const [row] = await getDb().select().from(zzzAccounts).where(eq(zzzAccounts.uid, "1700000001"));

    expect(result).toMatchObject({ ok: true, accountId: row.id });
  });

  it("只有 ltoken_v2、ltuid_v2 也能連結；少了建議的欄位時另外放在 warning", async () => {
    expect(await link.linkAccount(me, COOKIE, "all")).toMatchObject({ ok: true, warning: expect.stringContaining("cookie_token_v2") });
  });

  it("這個 HoYoLAB 帳號底下沒有絕區零角色、cookie 看不懂或 HoYoLAB 拒絕_回錯誤，不寫入", async () => {
    hoyolab.fetchGameRoles.mockResolvedValueOnce(ok([]));
    expect(await link.linkAccount(me, COOKIE)).toEqual({ ok: false, error: "這個 HoYoLAB 帳號底下沒有絕區零角色" });

    expect(await link.linkAccount(me, "not a cookie")).toMatchObject({ ok: false });
    hoyolab.fetchGameRoles.mockResolvedValueOnce({ ok: false, retcode: -100, message: "HoYoLAB cookie 已失效", cookieInvalid: true });
    expect(await link.linkAccount(me, COOKIE)).toEqual({ ok: false, error: "HoYoLAB cookie 已失效" });
    expect(await uids()).toEqual([]);
  });
});

// 站長的決定 絕區零的 UID 跟星穹鐵道一樣全站唯一
describe("UID 全站唯一：同一個遊戲帳號只能連結在一個人底下", () => {
  beforeEach(() => hoyolab.fetchGameRoles.mockResolvedValue(ok([SG])));

  it("別人已經連結的 UID_拒絕並說明，不改對方的 cookie 與擁有者", async () => {
    await link.linkAccount(me, COOKIE);
    const [before] = await rows();

    const result = await link.linkAccount(other, "ltoken_v2=v2_bob; ltuid_v2=42", "all");

    expect(result).toEqual({ ok: false, error: "UID 1700000001 已經被其他使用者連結了，同一個遊戲帳號只能連結在一個帳號底下" });
    expect((await rows())[0]).toMatchObject({ userId: me, cookieEncrypted: before.cookieEncrypted });
  });

  it("選了好幾個角色、其中一個被別人連結_整批都不寫入", async () => {
    hoyolab.fetchGameRoles.mockResolvedValue(ok([US]));
    await link.linkAccount(other, COOKIE, "all");
    hoyolab.fetchGameRoles.mockResolvedValue(ok([SG, US]));

    expect(await link.linkAccount(me, COOKIE, "all")).toMatchObject({ ok: false, error: expect.stringContaining("1000000002") });
    expect((await rows()).map((a) => [a.uid, a.userId])).toEqual([["1000000002", other]]);
  });

  it("自己重新連結同一個 UID_更新 cookie 並清掉失效標記", async () => {
    await link.linkAccount(me, COOKIE);
    await getDb().update(zzzAccounts).set({ cookieInvalid: true });

    expect(await link.linkAccount(me, "ltoken_v2=v2_new; ltuid_v2=42")).toMatchObject({ ok: true });
    expect((await rows())[0]).toMatchObject({ userId: me, cookieInvalid: false });
  });
});

describe("每個人的帳號各自一份：別人的帳號 id 當作不存在", () => {
  beforeEach(() => hoyolab.fetchGameRoles.mockResolvedValue(ok([SG])));

  it("帳號清單只有自己的，不含 cookie 也不含密文", async () => {
    await link.linkAccount(me, COOKIE);
    const [mine] = await rows();

    expect(await accounts.listAccountViews(other)).toEqual([]);
    const [view] = await accounts.listAccountViews(me);
    expect(view).toEqual({ id: mine.id, uid: "1700000001", nickname: "繩匠", region: "prod_gf_sg", level: 50, cookieInvalid: false, batteryAlertThreshold: null, autoRedeem: false, canAutoRedeem: false });
    expect(JSON.stringify(view)).not.toContain(mine.cookieEncrypted);
  });

  it("用別人的帳號 id 移除、同步 cookie 狀態、讀 cookie_都沒有效果", async () => {
    await link.linkAccount(me, COOKIE);
    const [mine] = await rows();

    await accounts.removeAccount(other, mine.id);
    expect(await accounts.syncCookieInvalid(other, mine.id, true)).toBe(false);
    expect(await accounts.pageAccount(other, mine.id)).toEqual({ ok: false, message: "找不到這個帳號，請重新整理頁面", cookieInvalid: false });

    expect(await rows()).toEqual([mine]);
    expect(expiredTags()).toEqual([]);
  });

  it("cookie 失效標記只改帳號 id 與擁有者都對得上的那一列；有改才讓帳號的快取失效", async () => {
    await link.linkAccount(me, COOKIE);
    const [mine] = await rows();

    expect(await accounts.setCookieInvalid({ id: mine.id, userId: other }, true)).toBe(false);
    expect((await rows())[0].cookieInvalid).toBe(false);
    expect(await accounts.syncCookieInvalid(me, mine.id, true)).toBe(true);
    expect(expiredTags()).toEqual(["zzz:accounts"]);
    expect(await accounts.syncCookieInvalid(me, mine.id, true)).toBe(false);
    expect((await rows())[0].cookieInvalid).toBe(true);
  });

  it("自己的帳號_讀得到 cookie；移除後就沒了", async () => {
    await link.linkAccount(me, COOKIE);
    const [mine] = await rows();

    expect(await accounts.pageAccount(me, mine.id)).toMatchObject({ ok: true, cookie: COOKIE, account: { id: mine.id } });
    await accounts.removeAccount(me, mine.id);
    expect(await rows()).toEqual([]);
  });

  it("cookie 解不開（換過金鑰）_回提示並當成失效，不丟例外", async () => {
    await getDb().insert(zzzAccounts).values({ userId: me, ltuid: "42", uid: "1700000009", region: "prod_gf_sg", cookieEncrypted: "v1:broken" });
    const [mine] = await rows();

    expect(await accounts.pageAccount(me, mine.id)).toMatchObject({ ok: false, cookieInvalid: true, message: expect.stringContaining("無法解密") });
  });

  it("刪除帳號時，連結的遊戲帳號一起刪除", async () => {
    await getDb().insert(zzzAccounts).values({ userId: me, ltuid: "42", uid: "1700000001", region: "prod_gf_sg", cookieEncrypted: encryptSecret(COOKIE) });

    await getDb().delete(coreUsers).where(eq(coreUsers.id, me));

    expect(await rows()).toEqual([]);
  });
});
