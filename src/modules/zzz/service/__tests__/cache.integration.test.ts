import { cacheLife } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { resetNextCache, tagged } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok, ROLE, zzzIndex } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);

stubCoreEnv();

const { cachedAccounts, cachedIndex } = await import("../cached");
const { linkAccount } = await import("../link");

const getDb = setupTestDb();
let me: string;
let other: string;

const account = async () => (await getDb().select().from(zzzAccounts))[0];

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  for (const fn of Object.values(hoyolab)) fn.mockReset();
  hoyolab.fetchGameRoles.mockResolvedValue(ok([ROLE]));
  // 回應裡夾帶 cookie 也不能跟著進到快取
  hoyolab.fetchIndex.mockResolvedValue({ ...ok(zzzIndex()), echo: COOKIE });
  await linkAccount(me, COOKIE);
  resetNextCache();
});

describe("cachedAccounts：帳號清單", () => {
  it("標 zzz:accounts、效期 db；快取裡沒有 cookie 原文也沒有密文", async () => {
    const { cookieEncrypted } = await account();

    const [view] = await cachedAccounts(me);

    expect(view).toMatchObject({ uid: "1700000001", nickname: "繩匠", level: 50, cookieInvalid: false });
    expect(JSON.stringify(view)).not.toContain("v2_secret_token");
    expect(JSON.stringify(view)).not.toContain(cookieEncrypted);
    expect(tagged()).toEqual(["zzz:accounts"]);
    expect(cacheLife).toHaveBeenCalledWith("db");
  });

  it("使用者 id 是參數：別人讀到的是自己的（空的）", async () => {
    expect(await cachedAccounts(other)).toEqual([]);
  });
});

describe("cachedIndex：戰績首頁不存資料庫，參數只有使用者與帳號 id", () => {
  it("在快取函式裡才解密 cookie、用帳號的 UID 與伺服器讀；回傳值沒有 cookie；只標 zzz:accounts、效期 hoyolab", async () => {
    const { id } = await account();

    const result = await cachedIndex(me, id);

    expect(hoyolab.fetchIndex).toHaveBeenCalledWith(COOKIE, "1700000001", "prod_gf_sg");
    expect(result).toMatchObject({ ok: true, index: { activeDays: 120 }, cookieInvalid: false });
    expect(JSON.stringify(result)).not.toContain("v2_secret_token");
    expect(tagged()).toEqual(["zzz:accounts"]);
    expect(cacheLife).toHaveBeenCalledWith("hoyolab");
  });

  it("讀不到（例如資料不公開）_只快取幾分鐘（external），打開設定後很快就看得到", async () => {
    hoyolab.fetchIndex.mockResolvedValue({ ok: false, retcode: 10102, message: "資料沒有公開", cookieInvalid: false });

    expect(await cachedIndex(me, (await account()).id)).toMatchObject({ ok: false, message: "資料沒有公開" });
    expect(cacheLife).toHaveBeenCalledWith("external");
    expect(cacheLife).not.toHaveBeenCalledWith("hoyolab");
  });

  it("別人的帳號 id_當作不存在，不向 HoYoLAB 查", async () => {
    expect(await cachedIndex(other, (await account()).id)).toMatchObject({ ok: false, message: "找不到這個帳號，請重新整理頁面" });
    expect(hoyolab.fetchIndex).not.toHaveBeenCalled();
  });
});
