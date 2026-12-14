import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { expireTags } from "@/core/cache";
import { decryptSecret } from "@/core/crypto";
import { db } from "@/core/db";
import { zzzAccounts, type ZzzAccount } from "../data/schema";
import { zzzTags } from "./cache-tags";

// 連結 登入 換新各自一個檔 共用這裡的工具
// 帳號 id 只在自己的帳號裡找 別人的當作不存在

/** 給 Server Action 的結果 失敗時的 error 直接顯示在畫面上 */
export type Outcome<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const UNDECRYPTABLE = "cookie 無法解密，請重新連結（換過 ENCRYPTION_KEY 的話，把舊金鑰放進 ENCRYPTION_KEY_PREVIOUS 即可恢復）";
export const ACCOUNT_NOT_FOUND = "找不到這個帳號，請重新整理頁面";

export const ownAccount = (userId: string, accountId: number) => and(eq(zzzAccounts.id, accountId), eq(zzzAccounts.userId, userId));

/**
 * HoYoLAB 的快取都標著帳號的 tag 有改到才讓它失效
 * 頁面才不會一直重查
 */
export type AccountChanges = { changed: boolean };

/** 結束時 有改到帳號才讓帳號的快取失效 中途出錯前改的也算 */
export async function trackingAccountChanges<T>(work: (changes: AccountChanges) => Promise<T>): Promise<T> {
  const changes: AccountChanges = { changed: false };
  try {
    return await work(changes);
  } finally {
    if (changes.changed) expireTags(zzzTags.accounts);
  }
}

/**
 * cookie 失效標記只從這裡寫 比對資料庫的值而不是記憶體裡的帳號
 * 擁有者也寫在同一個條件裡 回傳有沒有改
 */
export async function setCookieInvalid(account: Pick<ZzzAccount, "id" | "userId">, invalid: boolean, changes?: AccountChanges): Promise<boolean> {
  const updated = await db()
    .update(zzzAccounts)
    .set({ cookieInvalid: invalid, updatedAt: new Date() })
    .where(and(ownAccount(account.userId, account.id), ne(zzzAccounts.cookieInvalid, invalid)))
    .returning({ id: zzzAccounts.id });
  if (updated.length > 0 && changes) changes.changed = true;
  return updated.length > 0;
}

/**
 * 頁面向 HoYoLAB 送出前先取自己的帳號與 cookie
 * 只讀不寫才能放進快取 失效標記由頁面在回應後寫回
 */
export async function pageAccount(
  userId: string,
  accountId: number,
): Promise<{ ok: true; account: ZzzAccount; cookie: string } | { ok: false; message: string; cookieInvalid: boolean }> {
  const [account] = await db().select().from(zzzAccounts).where(ownAccount(userId, accountId));
  if (!account) return { ok: false, message: ACCOUNT_NOT_FOUND, cookieInvalid: false };
  try {
    return { ok: true, account, cookie: decryptSecret(account.cookieEncrypted) };
  } catch {
    return { ok: false, message: UNDECRYPTABLE, cookieInvalid: true };
  }
}

/** 不含 cookie 連密文也不回傳 才能放進快取 */
export type ZzzAccountView = Pick<ZzzAccount, "id" | "uid" | "nickname" | "region" | "level" | "cookieInvalid">;

export async function listAccountViews(userId: string): Promise<ZzzAccountView[]> {
  return db()
    .select({
      id: zzzAccounts.id,
      uid: zzzAccounts.uid,
      nickname: zzzAccounts.nickname,
      region: zzzAccounts.region,
      level: zzzAccounts.level,
      cookieInvalid: zzzAccounts.cookieInvalid,
    })
    .from(zzzAccounts)
    .where(eq(zzzAccounts.userId, userId))
    .orderBy(zzzAccounts.id);
}

export async function removeAccount(userId: string, id: number): Promise<void> {
  await db().delete(zzzAccounts).where(ownAccount(userId, id));
}

/**
 * 頁面在回應後依 HoYoLAB 的回應同步 cookie 失效標記
 * 有改才讓帳號的快取失效
 */
export async function syncCookieInvalid(userId: string, accountId: number, invalid: boolean): Promise<boolean> {
  const changed = await setCookieInvalid({ id: accountId, userId }, invalid);
  if (changed) expireTags(zzzTags.accounts);
  return changed;
}
