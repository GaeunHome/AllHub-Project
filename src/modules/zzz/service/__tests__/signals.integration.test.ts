import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/core/crypto";
import { coreServiceStatus } from "@/core/db/schema";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, captureWarnLog, loggedText } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";
import { hoyolab, ok } from "../../dev/fixtures";
import type { ChannelStat, SignalIndex, SignalPools, SRankRecord } from "../../lib/signals";

vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);

stubCoreEnv();

const { reportSignals, signalsFor } = await import("../signals");

const getDb = setupTestDb();
let me: string;
let other: string;
let accountId: number;

const noWait = async () => {};
const COOKIE = "ltoken_v2=v2_secret_ltoken; ltuid_v2=42; ltmid_v2=m; stoken=v2_secret_stoken";

async function insertAccount(userId: string, uid: string) {
  const [row] = await getDb()
    .insert(zzzAccounts)
    .values({ userId, ltuid: "42", uid, region: "prod_gf_sg", cookieEncrypted: encryptSecret(COOKIE) })
    .returning({ id: zzzAccounts.id });
  return row.id;
}

const stat = (channelId: ChannelStat["channelId"], total: number, sCount: number, pity: number, versions: string[]): ChannelStat => ({ channelId, total, sCount, pity, remaining: null, versions });
const index = (stats: ChannelStat[], overrides: Partial<SignalIndex> = {}) => ok<SignalIndex>({ currentVersion: "3.3", tickets: { encrypted: 3, master: 0, boopon: 7 }, stats, unknown: [], missing: [], ...overrides });
const pools = (records: SRankRecord[], missing: string[] = []) => ok<SignalPools>({ records, missing });
const s = (name: string, pulls: number, order: number, isUp: boolean, version: string): SRankRecord => ({ name, icon: null, pulls, isUp, order, version });
/** 每次問了哪個頻段 哪些版本 null 是目前版本 */
const asked = () => hoyolab.fetchSignalPools.mock.calls.map(([, , , channelId, versions]) => [channelId, versions]);

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  hoyolab.fetchSignalIndex.mockResolvedValue(index([]));
  hoyolab.fetchSignalPools.mockResolvedValue(pools([]));
  accountId = await insertAccount(me, "1700000001");
});

describe("打開頁面時讀", () => {
  it("用這個帳號的 cookie、UID 與伺服器；只問有抽過的頻段：目前版本問 cur_pool_stat，以前的版本一次最多 8 個", async () => {
    const versions = ["3.3", "3.2", "3.1", "3.0", "2.5", "2.4", "2.3", "2.2", "2.1", "2.0"];
    hoyolab.fetchSignalIndex.mockResolvedValue(index([stat(2, 300, 3, 20, versions), stat(3, 0, 0, 0, [])]));

    const read = await signalsFor(me, accountId, noWait);

    expect(read.ok).toBe(true);
    expect(hoyolab.fetchSignalIndex).toHaveBeenCalledExactlyOnceWith(COOKIE, "1700000001", "prod_gf_sg");
    expect(asked()).toEqual([
      [2, null],
      [2, ["3.2", "3.1", "3.0", "2.5", "2.4", "2.3", "2.2", "2.1"]],
      [2, ["2.0"]],
    ]);
  });

  it("目前版本與以前的版本收在一起，新的在前；歪的標出來；手上的調頻券照官方的", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue(index([stat(2, 150, 2, 20, ["3.3", "3.2"])]));
    hoyolab.fetchSignalPools.mockImplementation(async (_c: string, _u: string, _r: string, _id: number, versions: string[] | null) =>
      pools(versions === null ? [s("葉瞬光", 80, 130, true, "3.3")] : [s("柏妮思", 50, 50, false, "3.2")]),
    );

    const read = await signalsFor(me, accountId, noWait);

    expect(read.ok && read.tickets).toEqual({ encrypted: 3, master: 0, boopon: 7 });
    const exclusive = read.ok ? read.summaries.find((row) => row.channel.id === 2) : undefined;
    expect(exclusive?.sRanks.map((row) => [row.name, row.pulls, row.lost])).toEqual([
      ["葉瞬光", 80, false],
      ["柏妮思", 50, true],
    ]);
    expect(exclusive).toMatchObject({ pity: 20, sCount: 2, unlisted: 0, average: 65 });
  });

  it("每個頻段都有摘要（沒抽過的也在，畫面決定要不要列），照遊戲裡的順序", async () => {
    const read = await signalsFor(me, accountId, noWait);

    expect(read.ok && read.summaries.map((row) => row.channel.id)).toEqual([2, 3, 5, 1, 102, 103]);
    expect(read.ok && read.summaries.every((row) => row.total === 0 && row.sRanks.length === 0)).toBe(true);
  });

  it("請求之間隔 200ms，一個接一個問", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue(index([stat(2, 100, 1, 10, ["3.3", "3.2"]), stat(1, 60, 0, 60, ["3.1"])]));
    const sleep = vi.fn<(ms: number) => Promise<void>>(noWait);

    await signalsFor(me, accountId, sleep);

    expect(sleep.mock.calls).toEqual([[200], [200], [200], [200]]);
  });

  it("版本多到超過請求上限_算讀不完，不顯示少掉紀錄的數字", async () => {
    const many = Array.from({ length: 400 }, (_, i) => `${i}.0`);
    hoyolab.fetchSignalIndex.mockResolvedValue(index([stat(2, 999, 9, 0, many)]));

    const read = await signalsFor(me, accountId, noWait);

    expect(read).toMatchObject({ ok: false, serviceDown: true });
    expect(hoyolab.fetchSignalPools.mock.calls.length).toBeLessThanOrEqual(40);
  });
});

describe("讀不到", () => {
  it("cookie 被拒_不算服務有問題，不問各頻段", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode: 10001, message: "cookie 失效", cookieInvalid: true });

    expect(await signalsFor(me, accountId, noWait)).toMatchObject({ ok: false, serviceDown: false });
    expect(hoyolab.fetchSignalPools).not.toHaveBeenCalled();
  });

  it("登入過期而且有 stoken_交給頁面在回應後換新，請使用者等一下重新整理", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode: -100, message: "登入過期", cookieInvalid: true });

    expect(await signalsFor(me, accountId, noWait)).toMatchObject({ ok: false, loginExpired: true, serviceDown: false });
  });

  it("HoYoLAB 自己出問題（太頻繁）_算服務有問題，回 HoYoLAB 的原因", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue(index([stat(2, 100, 1, 10, ["3.3"])]));
    hoyolab.fetchSignalPools.mockResolvedValue({ ok: false, retcode: -110, message: "HoYoLAB 說查詢太頻繁（-110）", cookieInvalid: false });

    expect(await signalsFor(me, accountId, noWait)).toMatchObject({ ok: false, message: "HoYoLAB 說查詢太頻繁（-110）", serviceDown: true });
  });

  it.each([[10102], [10101], [1034], [5003], [10035], [10041]])("%i 是這個帳號自己的狀況（資料沒公開、今天的次數到了、要求驗證）_不算服務有問題", async (retcode) => {
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode, message: "這個帳號的問題", cookieInvalid: false });

    expect(await signalsFor(me, accountId, noWait)).toMatchObject({ ok: false, serviceDown: false });
  });

  it("讀不到不動帳號的 cookie 失效標記（只有即時便箋決定）", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode: 10001, message: "cookie 失效", cookieInvalid: true });

    await signalsFor(me, accountId, noWait);

    expect((await getDb().select().from(zzzAccounts))[0].cookieInvalid).toBe(false);
  });

  it("訊息與 log 不含 cookie；log 只記 retcode、缺的欄位名稱與認不得的卡池類型", async () => {
    const log = captureErrorLog();
    const warn = captureWarnLog();
    hoyolab.fetchSignalIndex.mockResolvedValue(index([stat(2, 100, 1, 10, ["3.3"])], { unknown: ["GACHA_TYPE_SOMETHING_NEW"], missing: ["cur_tickets"] }));
    hoyolab.fetchSignalPools.mockResolvedValue({ ok: false, retcode: -110, message: "太頻繁", cookieInvalid: false });

    const read = await signalsFor(me, accountId, noWait);

    expect(loggedText(log)).toContain("-110");
    expect(loggedText(warn)).toContain("cur_tickets");
    expect(loggedText(warn)).toContain("GACHA_TYPE_SOMETHING_NEW");
    expect(JSON.stringify(read) + loggedText(log) + loggedText(warn)).not.toMatch(/v2_secret/);
  });
});

describe("只看得到自己的（IDOR）", () => {
  it("別人的帳號 id：當作不存在，不對 HoYoLAB 發請求，也不用他的 cookie", async () => {
    const read = await signalsFor(other, accountId, noWait);

    expect(read).toMatchObject({ ok: false, serviceDown: false });
    expect(hoyolab.fetchSignalIndex).not.toHaveBeenCalled();
    expect(hoyolab.fetchSignalPools).not.toHaveBeenCalled();
  });
});

describe("系統狀態（快取函式裡不能寫資料庫 由頁面在回應後回報）", () => {
  const statusRow = async () => (await getDb().select().from(coreServiceStatus))[0];

  it("讀得到_正常", async () => {
    await reportSignals(await signalsFor(me, accountId, noWait));

    expect(await statusRow()).toMatchObject({ service: "zzz:signals", lastError: null });
    expect((await statusRow()).lastOkAt).not.toBeNull();
  });

  it("HoYoLAB 出問題_記下原因", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode: -110, message: "太頻繁", cookieInvalid: false });

    await reportSignals(await signalsFor(me, accountId, noWait));

    expect(await statusRow()).toMatchObject({ service: "zzz:signals", lastError: "太頻繁", lastOkAt: null });
  });

  it("快取裡的舊結果不算這次讀到的：別人剛記下的問題不會被舊的成功蓋掉", async () => {
    const old = await signalsFor(me, accountId, noWait);
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode: -110, message: "太頻繁", cookieInvalid: false });
    await reportSignals(await signalsFor(me, accountId, noWait));

    await reportSignals(old, old.readAt + 10 * 60_000);

    expect(await statusRow()).toMatchObject({ lastError: "太頻繁", lastOkAt: null });
  });

  it("cookie 被拒是使用者自己的問題_不算服務有問題，什麼都不記", async () => {
    hoyolab.fetchSignalIndex.mockResolvedValue({ ok: false, retcode: 10001, message: "cookie 失效", cookieInvalid: true });

    await reportSignals(await signalsFor(me, accountId, noWait));

    expect(await getDb().select().from(coreServiceStatus)).toEqual([]);
  });
});
