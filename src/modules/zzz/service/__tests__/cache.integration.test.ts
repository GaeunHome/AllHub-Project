import { cacheLife } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureWarnLog, loggedText, resetNextCache, tagged } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";
import { COOKIE, hoyolab, ok, ROLE, zzzIndex, zzzNote } from "../../dev/fixtures";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);

stubCoreEnv();

const { cachedAccounts, cachedAgent, cachedAgents, cachedCheckin, cachedIndex, cachedNote, cachedRedeemHistory, cachedRewards, cachedSignals, cachedWikiPortrait } = await import("../cached");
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
    expect(result).toMatchObject({ ok: true, index: { activeDays: 120 } });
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

describe("其他向 HoYoLAB 讀的資料：只放快取，參數是使用者與帳號 id，cookie 在函式裡才解密", () => {
  it("即時便箋：效期 external（5 分鐘），只標 zzz:accounts；回傳值沒有 cookie", async () => {
    hoyolab.fetchNote.mockResolvedValue({ ...ok(zzzNote()), echo: COOKIE });
    const { id } = await account();

    const result = await cachedNote(me, id);

    expect(hoyolab.fetchNote).toHaveBeenCalledWith(COOKIE, "1700000001", "prod_gf_sg");
    expect(result).toMatchObject({ ok: true, note: { battery: 182 }, cookieInvalid: false });
    expect(JSON.stringify(result)).not.toContain("v2_secret_token");
    expect(tagged()).toEqual(["zzz:accounts"]);
    expect(cacheLife).toHaveBeenCalledWith("external");
  });

  it("即時便箋有認不得的刮刮樂或錄影帶店狀態_記一行 log，只有欄位與值，不記 cookie", async () => {
    const log = captureWarnLog();
    hoyolab.fetchNote.mockResolvedValue(ok(zzzNote({ scratchCard: null, unknown: ["card_sign CardSignMaybe"] })));

    await cachedNote(me, (await account()).id);

    expect(loggedText(log)).toContain("card_sign CardSignMaybe");
    expect(loggedText(log)).not.toContain("v2_secret_token");
  });

  it("簽到狀態：效期 external，另外標 zzz:checkin（簽到後讓它失效）；這個月的獎勵：效期 hoyolab", async () => {
    hoyolab.fetchCheckinInfo.mockResolvedValue(ok({ isSigned: false, totalSignDay: 3 }));
    hoyolab.fetchCheckinHome.mockResolvedValue(ok({ month: 12, awards: [], missing: [] }));
    const { id } = await account();

    expect(await cachedCheckin(me, id)).toMatchObject({ ok: true, info: { totalSignDay: 3 } });
    expect(tagged()).toEqual(["zzz:accounts", "zzz:checkin"]);
    expect(cacheLife).toHaveBeenLastCalledWith("external");

    resetNextCache();
    expect(await cachedRewards(me, id)).toMatchObject({ ok: true, rewards: { month: 12 } });
    expect(tagged()).toEqual(["zzz:accounts"]);
    expect(cacheLife).toHaveBeenLastCalledWith("hoyolab");
  });

  it("代理人清單與單一代理人：效期 hoyolab，讀不到時 external；代理人 id 也是參數", async () => {
    hoyolab.fetchAgents.mockResolvedValue(ok({ agents: [], unknown: [], missing: [] }));
    hoyolab.fetchAgentDetail.mockResolvedValue({ ok: false, retcode: 10102, message: "資料沒有公開", cookieInvalid: false });
    const { id } = await account();

    expect(await cachedAgents(me, id)).toMatchObject({ ok: true, agents: [] });
    expect(cacheLife).toHaveBeenLastCalledWith("hoyolab");
    expect(await cachedAgent(me, id, 1191)).toMatchObject({ ok: false, message: "資料沒有公開" });
    expect(hoyolab.fetchAgentDetail).toHaveBeenCalledWith(COOKIE, "1700000001", "prod_gf_sg", 1191);
    expect(cacheLife).toHaveBeenLastCalledWith("external");
  });

  it("調頻紀錄不存資料庫：只標 zzz:accounts；讀得到效期 hoyolab、讀不到 external；回傳值沒有 cookie；別人的帳號當作不存在", async () => {
    const { id } = await account();
    hoyolab.fetchSignalIndex.mockResolvedValueOnce({ ...ok({ currentVersion: "3.3", tickets: { encrypted: 1, master: 0, boopon: 2 }, stats: [], unknown: [], missing: [] }), echo: COOKIE });

    const read = await cachedSignals(me, id);

    expect(read).toMatchObject({ ok: true, tickets: { encrypted: 1 } });
    expect(JSON.stringify(read)).not.toContain("v2_secret");
    expect(tagged()).toEqual(["zzz:accounts"]);
    expect(cacheLife).toHaveBeenLastCalledWith("hoyolab");

    hoyolab.fetchSignalIndex.mockResolvedValueOnce({ ok: false, retcode: -110, message: "太頻繁", cookieInvalid: false });
    expect(await cachedSignals(me, id)).toMatchObject({ ok: false });
    expect(cacheLife).toHaveBeenLastCalledWith("external");

    expect(await cachedSignals(other, id)).toMatchObject({ ok: false, message: "找不到這個帳號，請重新整理頁面" });
  });

  it("百科的全身立繪是公開資料：參數只有百科頁與造型，標 zzz:external 不標帳號；找到立繪效期 wiki（幾乎不會變），讀不到或沒有立繪 external", async () => {
    hoyolab.fetchWikiPortrait.mockResolvedValueOnce(ok({ portrait: "https://act-upload.hoyoverse.com/full.png?x-oss-process=image/resize,w_900/format,webp", missing: [] }));

    expect(await cachedWikiPortrait(537, "銀庭花信")).toBe("https://act-upload.hoyoverse.com/full.png?x-oss-process=image/resize,w_900/format,webp");
    expect(hoyolab.fetchWikiPortrait).toHaveBeenCalledWith(537, "銀庭花信");
    expect(tagged()).toEqual(["zzz:external"]);
    expect(cacheLife).toHaveBeenLastCalledWith("wiki");

    hoyolab.fetchWikiPortrait.mockResolvedValueOnce({ ok: false, retcode: null, message: "連不上", cookieInvalid: false });
    expect(await cachedWikiPortrait(537, null)).toBeNull();
    expect(cacheLife).toHaveBeenLastCalledWith("external");

    hoyolab.fetchWikiPortrait.mockResolvedValueOnce(ok({ portrait: null, missing: [] }));
    expect(await cachedWikiPortrait(999, null)).toBeNull();
    expect(cacheLife).toHaveBeenLastCalledWith("external");
  });

  it("自動兌換試過的碼：標 zzz:accounts 與 zzz:redeem-codes", async () => {
    expect(await cachedRedeemHistory(me, (await account()).id)).toEqual([]);
    expect(tagged()).toEqual(["zzz:accounts", "zzz:redeem-codes"]);
  });

  it("別人的帳號 id_當作不存在，不向 HoYoLAB 查", async () => {
    const { id } = await account();

    expect(await cachedNote(other, id)).toMatchObject({ ok: false, message: "找不到這個帳號，請重新整理頁面" });
    expect(await cachedAgents(other, id)).toMatchObject({ ok: false });
    expect(await cachedAgent(other, id, 1191)).toMatchObject({ ok: false });
    expect(await cachedCheckin(other, id)).toMatchObject({ ok: false });
    expect(await cachedRedeemHistory(other, id)).toEqual([]);
    expect(hoyolab.fetchNote).not.toHaveBeenCalled();
    expect(hoyolab.fetchAgents).not.toHaveBeenCalled();
    expect(hoyolab.fetchAgentDetail).not.toHaveBeenCalled();
    expect(hoyolab.fetchCheckinInfo).not.toHaveBeenCalled();
  });
});
