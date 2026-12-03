import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { hashPassword } from "../../auth/credentials";
import { coreAuditLogs, coreInvites, coreModuleDenials, coreUsers } from "../../db/schema";

// 重設密碼連結的金鑰從 SESSION_SECRET 衍生
stubCoreEnv();

const { AdminUserError, deleteUser, issuePasswordReset, listLastSeen, listLockedUsers, listModuleDenials, listRecentAuditLogs, listUsers, setModuleAccess, setUserDisabled, unlockUser } = await import("../service");
const { authenticate, findSessionUser } = await import("../../auth/users");
const { readResetToken } = await import("../../auth/password-reset");

const getDb = setupTestDb();
const NOW = new Date("2026-10-08T00:00:00Z");

async function createUser(username: string, extra: Partial<typeof coreUsers.$inferInsert> = {}) {
  const [user] = await getDb()
    .insert(coreUsers)
    .values({ username, passwordHash: "scrypt$secret-hash", ...extra })
    .returning();
  return user;
}

const userRow = async (id: string) => (await getDb().select().from(coreUsers).where(eq(coreUsers.id, id)))[0];

describe("listUsers", () => {
  it("依建立時間排列_只有帳號、暱稱、頭像、角色、建立時間與停用時間，不含密碼雜湊", async () => {
    const owner = await createUser("owner", { role: "owner", createdAt: new Date("2026-01-01T00:00:00Z") });
    const bob = await createUser("bob", { nickname: "小明", createdAt: new Date("2026-02-01T00:00:00Z"), disabledAt: NOW });

    expect(await listUsers()).toEqual([
      { id: owner.id, username: "owner", nickname: null, avatar: null, role: "owner", createdAt: new Date("2026-01-01T00:00:00Z"), disabledAt: null },
      { id: bob.id, username: "bob", nickname: "小明", avatar: null, role: "member", createdAt: new Date("2026-02-01T00:00:00Z"), disabledAt: NOW },
    ]);
    expect(JSON.stringify(await listUsers())).not.toContain("secret-hash");
  });
});

describe("setUserDisabled", () => {
  it("停用_記下時間；恢復_清掉", async () => {
    const owner = await createUser("owner", { role: "owner" });
    const bob = await createUser("bob");

    expect(await setUserDisabled(owner.id, bob.id, true, NOW)).toBe(true);
    expect((await userRow(bob.id)).disabledAt).toEqual(NOW);
    expect(await setUserDisabled(owner.id, bob.id, false, NOW)).toBe(true);
    expect((await userRow(bob.id)).disabledAt).toBeNull();
  });

  it("停用時 session 版本加一：恢復之後，停用前簽發的舊 cookie 也不能再用", async () => {
    const owner = await createUser("owner", { role: "owner" });
    const bob = await createUser("bob", { sessionVersion: 3 });
    expect(await findSessionUser({ userId: bob.id, version: 3 })).not.toBeNull();

    await setUserDisabled(owner.id, bob.id, true, NOW);
    expect((await userRow(bob.id)).sessionVersion).toBe(4);
    await setUserDisabled(owner.id, bob.id, false, NOW);

    expect((await userRow(bob.id)).sessionVersion).toBe(4);
    expect(await findSessionUser({ userId: bob.id, version: 3 })).toBeNull();
  });

  it("不能停用自己", async () => {
    const owner = await createUser("owner", { role: "owner" });

    await expect(setUserDisabled(owner.id, owner.id, true, NOW)).rejects.toThrow(new AdminUserError("不能停用自己的帳號"));
    expect((await userRow(owner.id)).disabledAt).toBeNull();
  });

  it("帳號不存在_回 false", async () => {
    const owner = await createUser("owner", { role: "owner" });

    expect(await setUserDisabled(owner.id, "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f", true, NOW)).toBe(false);
  });
});

describe("deleteUser", () => {
  it("刪除帳號_連同他建立的邀請", async () => {
    const owner = await createUser("owner", { role: "owner" });
    const other = await createUser("owner2", { role: "owner" });
    await getDb().insert(coreInvites).values({ tokenHash: "b".repeat(64), createdBy: other.id, expiresAt: NOW, maxUses: 1 });

    expect(await deleteUser(owner.id, other.id)).toBe(true);
    expect(await userRow(other.id)).toBeUndefined();
    expect(await getDb().select().from(coreInvites)).toEqual([]);
  });

  it("不能刪除自己（要刪除自己的帳號請到帳號頁）", async () => {
    const owner = await createUser("owner", { role: "owner" });

    await expect(deleteUser(owner.id, owner.id)).rejects.toThrow(new AdminUserError("不能在管理頁刪除自己的帳號"));
    expect(await userRow(owner.id)).toBeDefined();
  });

  it("帳號不存在_回 false", async () => {
    const owner = await createUser("owner", { role: "owner" });

    expect(await deleteUser(owner.id, "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f")).toBe(false);
  });
});

describe("listLastSeen", () => {
  it("每個有紀錄的人的最後上線時間；還沒有紀錄的不列", async () => {
    const alice = await createUser("alice", { lastSeenAt: new Date("2026-10-07T12:00:00Z") });
    await createUser("bob");

    expect(await listLastSeen()).toEqual(new Map([[alice.id, new Date("2026-10-07T12:00:00Z")]]));
  });
});

describe("listLockedUsers", () => {
  it("只列出鎖定還沒到期的帳號與鎖定期限", async () => {
    const locked = await createUser("alice", { lockedUntil: new Date(NOW.getTime() + 10 * 60_000), failedLogins: 5 });
    await createUser("bob", { lockedUntil: new Date(NOW.getTime() - 1), failedLogins: 5 });
    await createUser("carol");

    expect(await listLockedUsers(NOW)).toEqual([{ id: locked.id, lockedUntil: new Date(NOW.getTime() + 10 * 60_000) }]);
  });
});

// 解除鎖定後登入會用正式參數重新雜湊 機器忙時 scrypt 會超過預設的 5 秒
describe("unlockUser", { timeout: 30_000 }, () => {
  it("只把失敗次數歸零、清掉鎖定期限；密碼雜湊、停用狀態與 session 版本都不變", async () => {
    const bob = await createUser("bob", { failedLogins: 7, lockedUntil: new Date(Date.now() + 3_600_000), disabledAt: NOW, sessionVersion: 3 });

    expect(await unlockUser(bob.id)).toBe(true);

    const after = await userRow(bob.id);
    expect(after).toMatchObject({ failedLogins: 0, lockedUntil: null, passwordHash: bob.passwordHash, disabledAt: NOW, sessionVersion: 3 });
  });

  it("帳號不存在_回 false", async () => {
    expect(await unlockUser("6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f")).toBe(false);
  });

  it("解除鎖定之後_可以用正確密碼登入", async () => {
    const password = "Plum blossom 2026";
    const bob = await createUser("bob", { passwordHash: await hashPassword(password, { N: 1024, r: 8, p: 1 }) });
    for (let i = 0; i < 5; i++) await authenticate("bob", "wrong password!!");
    expect(await authenticate("bob", password)).toBeNull();

    expect(await unlockUser(bob.id)).toBe(true);

    expect(await authenticate("bob", password)).toEqual({ id: bob.id, sessionVersion: 1 });
  });
});

describe("issuePasswordReset：站長替別人產生重設密碼連結", () => {
  it("替別人產生_連結對應那個人與他目前的 session 版本，1 小時後到期；產生本身不改密碼也不登出", async () => {
    const owner = await createUser("owner", { role: "owner" });
    const bob = await createUser("bob", { sessionVersion: 4 });

    const issued = await issuePasswordReset(owner.id, bob.id, NOW);

    expect(issued).toMatchObject({ username: "bob", expiresAt: new Date(NOW.getTime() + 3_600_000) });
    expect(readResetToken(issued!.token, NOW)).toEqual({ ok: true, claims: { userId: bob.id, version: 4 } });
    expect(await userRow(bob.id)).toMatchObject({ passwordHash: bob.passwordHash, sessionVersion: 4 });
  });

  it("不能替自己產生（自己改密碼走帳號頁）", async () => {
    const owner = await createUser("owner", { role: "owner" });

    await expect(issuePasswordReset(owner.id, owner.id, NOW)).rejects.toThrow(AdminUserError);
  });

  it("被停用的帳號不能產生", async () => {
    const owner = await createUser("owner", { role: "owner" });
    const bob = await createUser("bob", { disabledAt: NOW });

    await expect(issuePasswordReset(owner.id, bob.id, NOW)).rejects.toThrow(AdminUserError);
  });

  it("帳號不存在_回 null", async () => {
    const owner = await createUser("owner", { role: "owner" });

    expect(await issuePasswordReset(owner.id, "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f", NOW)).toBeNull();
  });
});

describe("模組權限", () => {
  const denials = () => getDb().select({ userId: coreModuleDenials.userId, moduleId: coreModuleDenials.moduleId }).from(coreModuleDenials);

  it("預設全部能用：資料表一列都沒有；關掉才記一列，恢復就刪掉", async () => {
    const bob = await createUser("bob");
    expect(await denials()).toEqual([]);

    expect(await setModuleAccess(bob.id, "savings", false)).toBe(true);
    expect(await denials()).toEqual([{ userId: bob.id, moduleId: "savings" }]);

    expect(await setModuleAccess(bob.id, "savings", true)).toBe(true);
    expect(await denials()).toEqual([]);
  });

  it("重複關掉、重複恢復都沒有錯，也不會多一列", async () => {
    const bob = await createUser("bob");

    await setModuleAccess(bob.id, "savings", false);
    await setModuleAccess(bob.id, "savings", false);
    expect(await denials()).toHaveLength(1);

    await setModuleAccess(bob.id, "savings", true);
    expect(await setModuleAccess(bob.id, "savings", true)).toBe(true);
    expect(await denials()).toEqual([]);
  });

  it("只改那個人的那個模組，別人與別的模組不受影響", async () => {
    const bob = await createUser("bob");
    const carol = await createUser("carol");
    await setModuleAccess(bob.id, "savings", false);
    await setModuleAccess(bob.id, "twitch", false);
    await setModuleAccess(carol.id, "savings", false);

    await setModuleAccess(bob.id, "savings", true);

    expect(await listModuleDenials()).toEqual(
      expect.arrayContaining([
        { userId: bob.id, moduleId: "twitch" },
        { userId: carol.id, moduleId: "savings" },
      ]),
    );
    expect(await listModuleDenials()).toHaveLength(2);
  });

  it("站長一律全部能用：不能關掉，也不寫入", async () => {
    const owner = await createUser("owner", { role: "owner" });

    await expect(setModuleAccess(owner.id, "savings", false)).rejects.toBeInstanceOf(AdminUserError);
    expect(await denials()).toEqual([]);
  });

  it("帳號已經不在_回 false，不寫入", async () => {
    expect(await setModuleAccess("6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f", "savings", false)).toBe(false);
    expect(await denials()).toEqual([]);
  });
});

describe("listRecentAuditLogs：管理頁面板裡那個人最近的操作", () => {
  const BATCH = "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f";
  const log = (actorId: string | null, actorName: string, action: string, minute: number) => ({
    batchId: BATCH,
    actorId,
    actorName,
    ip: "203.0.113.5",
    module: "auth",
    action,
    outcome: "success" as const,
    createdAt: new Date(NOW.getTime() + minute * 60_000),
  });

  it("只列這個帳號自己做的，新的在前面，最多幾筆照呼叫的人給的", async () => {
    const bob = await createUser("bob");
    const carol = await createUser("carol");
    await getDb()
      .insert(coreAuditLogs)
      .values([log(bob.id, "bob", "登入成功", 1), log(carol.id, "carol", "登入成功", 2), log(bob.id, "bob", "開放模組", 3), log(bob.id, "bob", "登出", 4), log(null, "（未登入）", "登入失敗", 5)]);

    const rows = await listRecentAuditLogs(bob.id, 2);

    expect(rows.map((row) => row.action)).toEqual(["登出", "開放模組"]);
    expect(rows.every((row) => row.actorId === bob.id)).toBe(true);
  });

  it("沒有紀錄_空陣列", async () => {
    const bob = await createUser("bob");

    expect(await listRecentAuditLogs(bob.id, 5)).toEqual([]);
  });
});
