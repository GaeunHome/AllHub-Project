import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { coreUsers } from "../db/schema";
import { coreEnv } from "../env";
import { USER_ID_PATTERN } from "../ids";
import { HOUR_MS } from "../time";
import { hashPassword, newPasswordProblem } from "./credentials";

// 站長產生的重設密碼連結不存資料庫 HMAC 簽使用者 id session 版本與到期時間
// 設好新密碼時版本加一 用過的連結就對不上 所有裝置也一起登出

export const RESET_LINK_TTL_MS = HOUR_MS;
const TOKEN_PATTERN = /^([0-9a-f-]{36})\.([1-9]\d{0,9})\.(\d{13})\.([A-Za-z0-9_-]{43})$/;

export type ResetClaims = { userId: string; version: number };
export type ResetLinkProblem = "invalid" | "expired";

export const RESET_LINK_MESSAGES: Record<ResetLinkProblem, string> = {
  invalid: "這個重設密碼連結無效或已經用過，請找站長重新產生",
  expired: "這個重設密碼連結已經過期（1 小時內有效），請找站長重新產生",
};

/** 跟 session 驗證碼與 IP 雜湊用不同標籤衍生 同一個 SESSION_SECRET 也不共用金鑰 */
function resetKey(secret: string): Buffer {
  return createHmac("sha256", secret).update("allhub:password-reset").digest();
}

function sign({ userId, version }: ResetClaims, expiresAt: number, secret: string): string {
  return createHmac("sha256", resetKey(secret)).update(`password-reset|${userId}|${version}|${expiresAt}`).digest("base64url");
}

function sameMac(expected: string, actual: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createResetToken(claims: ResetClaims, now = new Date(), secret = coreEnv().SESSION_SECRET): { token: string; expiresAt: Date } {
  const expiresAt = now.getTime() + RESET_LINK_TTL_MS;
  return { token: `${claims.userId}.${claims.version}.${expiresAt}.${sign(claims, expiresAt, secret)}`, expiresAt: new Date(expiresAt) };
}

/** 只驗格式 簽章與期限 不查資料庫 版本與停用由資料庫比對 */
export function readResetToken(token: string, now = new Date(), secret = coreEnv().SESSION_SECRET): { ok: true; claims: ResetClaims } | { ok: false; problem: ResetLinkProblem } {
  const match = TOKEN_PATTERN.exec(token);
  if (!match || !USER_ID_PATTERN.test(match[1])) return { ok: false, problem: "invalid" };
  const claims = { userId: match[1], version: Number(match[2]) };
  const expiresAt = Number(match[3]);
  if (!sameMac(sign(claims, expiresAt, secret), match[4])) return { ok: false, problem: "invalid" };
  // 簽章對了才說過期 改過期限的連結不會被當成只是過期
  if (expiresAt <= now.getTime()) return { ok: false, problem: "expired" };
  return { ok: true, claims };
}

/** 用過 改過密碼 停用或刪除後版本對不上或查不到 */
const usableBy = ({ userId, version }: ResetClaims) => and(eq(coreUsers.id, userId), eq(coreUsers.sessionVersion, version), isNull(coreUsers.disabledAt));

export type ResetTarget = { ok: true; userId: string; username: string } | { ok: false; problem: ResetLinkProblem };

/** 打開連結時先確認還能不能用 不能用的不顯示表單 */
export async function findResetTarget(token: string, now = new Date()): Promise<ResetTarget> {
  const read = readResetToken(token, now);
  if (!read.ok) return read;
  const [user] = await db().select({ username: coreUsers.username }).from(coreUsers).where(usableBy(read.claims));
  return user ? { ok: true, userId: read.claims.userId, username: user.username } : { ok: false, problem: "invalid" };
}

export type ResetPasswordResult = { ok: true; userId: string; username: string } | { ok: false; reason: ResetLinkProblem | "weak"; error: string };

/** 成功時版本加一並解除登入鎖定 忘記密碼的人多半也試錯到被鎖住了 */
export async function resetPasswordWithToken(token: string, newPassword: string, now = new Date()): Promise<ResetPasswordResult> {
  const read = readResetToken(token, now);
  if (!read.ok) return { ok: false, reason: read.problem, error: RESET_LINK_MESSAGES[read.problem] };
  const problem = newPasswordProblem(newPassword);
  if (problem) return { ok: false, reason: "weak", error: problem };

  const [user] = await db()
    .update(coreUsers)
    .set({ passwordHash: await hashPassword(newPassword), sessionVersion: sql`${coreUsers.sessionVersion} + 1`, failedLogins: 0, lockedUntil: null, updatedAt: now })
    // 版本還對得上才寫 同一條連結同時送出兩次也只有一次成功
    .where(usableBy(read.claims))
    .returning({ username: coreUsers.username });
  return user ? { ok: true, userId: read.claims.userId, username: user.username } : { ok: false, reason: "invalid", error: RESET_LINK_MESSAGES.invalid };
}
