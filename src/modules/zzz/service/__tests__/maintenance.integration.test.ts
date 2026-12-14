import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { insertTestUser, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { captureErrorLog, expiredTags } from "@/dev/test-helpers";
import { zzzAccounts } from "../../data/schema";

const CURRENT = randomBytes(32).toString("base64");
const OLD = randomBytes(32).toString("base64");

stubCoreEnv({ ENCRYPTION_KEY: CURRENT, ENCRYPTION_KEY_PREVIOUS: OLD });

const { createKeyring, decryptSecret, encryptSecret, needsReencrypt } = await import("@/core/crypto");
const { reencryptCookies } = await import("../maintenance");

const getDb = setupTestDb();
let owner: string;
const cookie = (uid: string) => `ltoken_v2=v2_secret_${uid}; ltuid_v2=${uid}; stoken=v2_stoken_${uid}`;
const insertAccount = (uid: string, cookieEncrypted: string) => getDb().insert(zzzAccounts).values({ userId: owner, ltuid: uid, uid, region: "prod_gf_sg", cookieEncrypted });
const storedCookie = async (uid: string) => (await getDb().select().from(zzzAccounts).where(eq(zzzAccounts.uid, uid)))[0].cookieEncrypted;

beforeEach(async () => {
  owner = await insertTestUser(getDb(), "alice");
});

// 換 ENCRYPTION_KEY 的步驟要等這個排程回報 0 筆才能移除舊金鑰 見 docs/deploy.md
describe("reencryptCookies：zzz:reencrypt 把舊金鑰加密的 cookie（含 stoken）改用目前的金鑰", () => {
  it("舊金鑰的改用目前金鑰、目前金鑰的不動；移除舊金鑰後照樣解得開", async () => {
    const current = encryptSecret(cookie("1"));
    await insertAccount("1", current);
    await insertAccount("2", encryptSecret(cookie("2"), createKeyring(OLD)));

    expect(await reencryptCookies()).toBe("2 筆 cookie，重新加密 1 筆");

    expect(await storedCookie("1")).toBe(current);
    expect(needsReencrypt(await storedCookie("2"))).toBe(false);
    expect(decryptSecret(await storedCookie("2"), createKeyring(CURRENT))).toBe(cookie("2"));
  });

  it("解不開的跳過並計入失敗_其他照樣處理_log 不含 cookie", async () => {
    const log = captureErrorLog();
    await insertAccount("1", encryptSecret(cookie("1"), createKeyring(randomBytes(32).toString("base64"))));
    await insertAccount("2", encryptSecret(cookie("2"), createKeyring(OLD)));

    expect(await reencryptCookies()).toBe("2 筆 cookie，重新加密 1 筆（1 筆失敗，詳見伺服器 log）");
    expect(JSON.stringify(log.mock.calls)).not.toContain("v2_secret");
  });

  it("沒有帳號_說沒有；帳號的快取只在真的重新加密了才失效", async () => {
    expect(await reencryptCookies()).toBe("沒有連結的帳號");

    await insertAccount("1", encryptSecret(cookie("1")));
    await reencryptCookies();
    expect(expiredTags()).toEqual([]);

    await insertAccount("2", encryptSecret(cookie("2"), createKeyring(OLD)));
    await reencryptCookies();
    expect(expiredTags()).toEqual(["zzz:accounts"]);
  });
});
