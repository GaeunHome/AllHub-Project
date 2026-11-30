import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { coreUsers } from "../../db/schema";
import { hashPassword, verifyPassword } from "../credentials";

const SECRET = "s".repeat(32);
stubCoreEnv({ SESSION_SECRET: SECRET });

const { createResetToken, findResetTarget, readResetToken, resetPasswordWithToken } = await import("../password-reset");
const { authenticate, findSessionUser } = await import("../users");

const getDb = setupTestDb();
const FAST = { N: 1024, r: 8, p: 1 };
const OLD_PASSWORD = "Correct horse battery";
const NEW_PASSWORD = "Plum blossom 2026";
const NOW = new Date("2026-11-30T03:00:00Z");
const MINUTE = 60_000;

async function createUser(username: string, extra: Partial<typeof coreUsers.$inferInsert> = {}) {
  const [user] = await getDb()
    .insert(coreUsers)
    .values({ username, passwordHash: await hashPassword(OLD_PASSWORD, FAST), ...extra })
    .returning();
  return user;
}

const userRow = async (id: string) => (await getDb().select().from(coreUsers).where(eq(coreUsers.id, id)))[0];
const tokenFor = (user: { id: string; sessionVersion: number }, now = NOW) => createResetToken({ userId: user.id, version: user.sessionVersion }, now).token;

/** 換掉 token 的第幾段 其他照舊 */
function tamper(token: string, index: number, value: string): string {
  const parts = token.split(".");
  parts[index] = value;
  return parts.join(".");
}

describe("重設密碼連結的 token（HMAC 簽使用者 id、session 版本與到期時間，不存資料庫）", () => {
  it("讀回來是同一個人與同一個版本；1 小時後到期", async () => {
    const bob = await createUser("bob");
    const { token, expiresAt } = createResetToken({ userId: bob.id, version: bob.sessionVersion }, NOW);

    expect(readResetToken(token, NOW)).toEqual({ ok: true, claims: { userId: bob.id, version: 1 } });
    expect(expiresAt).toEqual(new Date(NOW.getTime() + 60 * MINUTE));
    expect(readResetToken(token, new Date(NOW.getTime() + 59 * MINUTE)).ok).toBe(true);
    expect(readResetToken(token, new Date(NOW.getTime() + 60 * MINUTE))).toEqual({ ok: false, problem: "expired" });
  });

  it("改過的 token 一律無效：換使用者 id、版本、到期時間或簽章都被拒，改了期限也不會被當成只是過期", async () => {
    const [alice, bob] = [await createUser("alice", { role: "owner" }), await createUser("bob")];
    const token = tokenFor(bob);
    const later = String(NOW.getTime() + 24 * 60 * MINUTE);

    for (const forged of [tamper(token, 0, alice.id), tamper(token, 1, "2"), tamper(token, 2, later), tamper(token, 3, "A".repeat(43)), `${token}x`, "", "not-a-token"]) {
      expect(readResetToken(forged, NOW), forged).toEqual({ ok: false, problem: "invalid" });
    }
    expect(readResetToken(tamper(token, 2, later), new Date(NOW.getTime() + 2 * 60 * MINUTE))).toEqual({ ok: false, problem: "invalid" });
  });

  it("金鑰從 SESSION_SECRET 衍生：用別的密鑰簽的被拒", async () => {
    const bob = await createUser("bob");
    const { token } = createResetToken({ userId: bob.id, version: 1 }, NOW, "x".repeat(32));

    expect(readResetToken(token, NOW)).toEqual({ ok: false, problem: "invalid" });
  });

  it("token 裡沒有密碼雜湊或密鑰", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);

    expect(token).not.toContain(SECRET);
    expect(token).not.toContain(bob.passwordHash);
  });
});

describe("findResetTarget：打開連結時先確認還能不能用", () => {
  it("有效的連結_回傳是哪個帳號", async () => {
    const bob = await createUser("bob");

    expect(await findResetTarget(tokenFor(bob), NOW)).toEqual({ ok: true, userId: bob.id, username: "bob" });
  });

  it("過期的寫過期；改過密碼（版本變了）、停用或刪除的帳號都是無效", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);

    expect(await findResetTarget(token, new Date(NOW.getTime() + 61 * MINUTE))).toEqual({ ok: false, problem: "expired" });

    await getDb().update(coreUsers).set({ sessionVersion: 2 }).where(eq(coreUsers.id, bob.id));
    expect(await findResetTarget(token, NOW)).toEqual({ ok: false, problem: "invalid" });

    const carol = await createUser("carol", { disabledAt: NOW });
    expect(await findResetTarget(tokenFor(carol), NOW)).toEqual({ ok: false, problem: "invalid" });

    const dave = await createUser("dave");
    const daveToken = tokenFor(dave);
    await getDb().delete(coreUsers).where(eq(coreUsers.id, dave.id));
    expect(await findResetTarget(daveToken, NOW)).toEqual({ ok: false, problem: "invalid" });
  });
});

// 每次設新密碼都用正式的 scrypt 參數 機器忙時預設的 5 秒不夠
describe("resetPasswordWithToken", { timeout: 30_000 }, () => {
  it("設好新密碼：新密碼登入得了、舊的不行；session 版本加一（所有裝置登出）；登入鎖定一起解除", async () => {
    const bob = await createUser("bob", { failedLogins: 7, lockedUntil: new Date(Date.now() + 30 * MINUTE) });

    expect(await resetPasswordWithToken(tokenFor(bob), NEW_PASSWORD, NOW)).toEqual({ ok: true, userId: bob.id, username: "bob" });

    const after = await userRow(bob.id);
    expect(after.sessionVersion).toBe(2);
    expect(after.failedLogins).toBe(0);
    expect(after.lockedUntil).toBeNull();
    expect(await verifyPassword(NEW_PASSWORD, after.passwordHash)).toBe(true);
    expect(await findSessionUser({ userId: bob.id, version: 1 })).toBeNull();
    expect(await authenticate("bob", OLD_PASSWORD)).toBeNull();
    expect(await authenticate("bob", NEW_PASSWORD)).toEqual({ id: bob.id, sessionVersion: 2 });
  });

  it("用過一次就失效：同一條連結第二次被拒，密碼不會再被改", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);

    await resetPasswordWithToken(token, NEW_PASSWORD, NOW);
    const hashAfterFirst = (await userRow(bob.id)).passwordHash;

    expect(await resetPasswordWithToken(token, "Another Secret 99", NOW)).toMatchObject({ ok: false, reason: "invalid" });
    expect((await userRow(bob.id)).passwordHash).toBe(hashAfterFirst);
    expect((await userRow(bob.id)).sessionVersion).toBe(2);
  });

  it("同一條連結同時送出兩次_只有一次成功", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);

    const results = await Promise.all([resetPasswordWithToken(token, NEW_PASSWORD, NOW), resetPasswordWithToken(token, "Another Secret 99", NOW)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect((await userRow(bob.id)).sessionVersion).toBe(2);
  });

  it("A 的連結只改得到 A：別人的帳號不受影響，把 id 換成別人的也被拒", async () => {
    const [alice, bob] = [await createUser("alice", { role: "owner" }), await createUser("bob")];
    const aliceBefore = await userRow(alice.id);

    await resetPasswordWithToken(tokenFor(bob), NEW_PASSWORD, NOW);
    expect(await resetPasswordWithToken(tamper(tokenFor(bob), 0, alice.id), NEW_PASSWORD, NOW)).toMatchObject({ ok: false, reason: "invalid" });

    expect(await userRow(alice.id)).toEqual(aliceBefore);
  });

  it("過期的連結_不改密碼，回過期", async () => {
    const bob = await createUser("bob");

    expect(await resetPasswordWithToken(tokenFor(bob), NEW_PASSWORD, new Date(NOW.getTime() + 61 * MINUTE))).toMatchObject({ ok: false, reason: "expired" });
    expect((await userRow(bob.id)).passwordHash).toBe(bob.passwordHash);
  });

  it("被停用的帳號不能用", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);
    await getDb().update(coreUsers).set({ disabledAt: NOW }).where(eq(coreUsers.id, bob.id));

    expect(await resetPasswordWithToken(token, NEW_PASSWORD, NOW)).toMatchObject({ ok: false, reason: "invalid" });
    expect((await userRow(bob.id)).passwordHash).toBe(bob.passwordHash);
  });

  it("新密碼不合規則（同註冊與改密碼：8 字以上、有大小寫）_不改，連結還能再用", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);

    expect(await resetPasswordWithToken(token, "short", NOW)).toMatchObject({ ok: false, reason: "weak" });
    expect(await resetPasswordWithToken(token, "all lowercase words", NOW)).toMatchObject({ ok: false, reason: "weak" });
    expect((await userRow(bob.id)).sessionVersion).toBe(1);
    expect((await resetPasswordWithToken(token, NEW_PASSWORD, NOW)).ok).toBe(true);
  });

  it("帳號已經改過密碼（版本變了）_舊連結不能用", async () => {
    const bob = await createUser("bob");
    const token = tokenFor(bob);
    await getDb().update(coreUsers).set({ sessionVersion: 2 }).where(eq(coreUsers.id, bob.id));

    expect(await resetPasswordWithToken(token, NEW_PASSWORD, NOW)).toMatchObject({ ok: false, reason: "invalid" });
  });
});
