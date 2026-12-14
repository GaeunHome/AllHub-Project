import "server-only";
import { and, eq, getTableColumns, ne } from "drizzle-orm";
import { expireTags } from "@/core/cache";
import { decryptSecret } from "@/core/crypto";
import { db } from "@/core/db";
import { coreUsers } from "@/core/db/schema";
import { activeOwnerOf } from "@/core/db/users";
import { logError } from "@/core/errors";
import { withAccountIds } from "../lib/cookie";
import { redeemCookieProblem } from "../lib/redeem";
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

/** 換了 ENCRYPTION_KEY 這類解密失敗時回 null 並標記失效 頁面仍能移除或重新連結 */
export async function cookieOf(account: ZzzAccount, changes?: AccountChanges): Promise<string | null> {
  try {
    return decryptSecret(account.cookieEncrypted);
  } catch {
    await setCookieInvalid(account, true, changes);
    return null;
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

/** 擁有者被停用或被關掉絕區零時凍結 排程不用他的 cookie 簽到 查便箋或兌換 */
export async function listAccounts(): Promise<ZzzAccount[]> {
  return db().select(getTableColumns(zzzAccounts)).from(zzzAccounts).innerJoin(coreUsers, activeOwnerOf(zzzAccounts.userId, "zzz")).orderBy(zzzAccounts.id);
}

/** 非官方介面 不同的 HoYoLAB 帳號同時處理幾個就好 不要一次送太多 */
export const HOYOLAB_CONCURRENCY = 3;

/** 排程只在這段時間內開始新的帳號 做完還在 Vercel 的 300 秒內 照星穹鐵道 */
export const CRON_BUDGET_MS = 180_000;

/**
 * ltuid 是貼上的 cookie 自填的值 沒有向 HoYoLAB 確認過
 * 排程的分組與去重一律加上擁有者 別人填了同一個值也不會讓我的帳號被略過
 */
export const hoyolabAccountKey = (account: Pick<ZzzAccount, "userId" | "ltuid">) => `${account.userId}:${account.ltuid}`;

/** 同一個人同一個 HoYoLAB 帳號的角色排在同一組 保持原本的順序 */
export function byHoyolabAccount(accounts: ZzzAccount[]): ZzzAccount[][] {
  return [...Map.groupBy(accounts, hoyolabAccountKey).values()];
}

/** 單一帳號出錯不能中斷整批排程 錯誤細節只進 log */
export async function isolate<T extends object>(account: ZzzAccount, work: () => Promise<Outcome<T>>): Promise<Outcome<T>> {
  try {
    return await work();
  } catch (error) {
    logError("zzz", "處理帳號時發生錯誤", error, account.uid);
    return { ok: false, error: "發生錯誤（詳見伺服器 log）" };
  }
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

/**
 * 不含 cookie 連密文也不回傳 才能放進快取
 * canAutoRedeem 是 cookie 有沒有兌換要用的鍵
 */
export type ZzzAccountView = Pick<ZzzAccount, "id" | "uid" | "nickname" | "region" | "level" | "cookieInvalid" | "batteryAlertThreshold" | "autoRedeem"> & { canAutoRedeem: boolean };

export async function listAccountViews(userId: string): Promise<ZzzAccountView[]> {
  const rows = await db()
    .select({
      id: zzzAccounts.id,
      uid: zzzAccounts.uid,
      nickname: zzzAccounts.nickname,
      region: zzzAccounts.region,
      level: zzzAccounts.level,
      cookieInvalid: zzzAccounts.cookieInvalid,
      batteryAlertThreshold: zzzAccounts.batteryAlertThreshold,
      autoRedeem: zzzAccounts.autoRedeem,
      cookieEncrypted: zzzAccounts.cookieEncrypted,
    })
    .from(zzzAccounts)
    .where(eq(zzzAccounts.userId, userId))
    .orderBy(zzzAccounts.id);
  return rows.map(({ cookieEncrypted, ...view }) => ({ ...view, canAutoRedeem: redeemKeysProblem(cookieEncrypted) === null }));
}

/** 兌換要 cookie_token_v2 與帳號 id 送出時會用 lt 開頭的值補上 account_ 開頭的鍵 */
function redeemKeysProblem(cookieEncrypted: string): string | null {
  try {
    return redeemCookieProblem(withAccountIds(decryptSecret(cookieEncrypted)));
  } catch {
    return UNDECRYPTABLE;
  }
}

/**
 * 打開前先確認 cookie 有兌換要用的鍵 沒有的話說明要補哪些
 * 關掉不用檢查 試過的兌換碼留著 再打開時不會重送
 */
export async function setAutoRedeem(userId: string, id: number, enabled: boolean): Promise<Outcome> {
  const [account] = await db().select({ cookieEncrypted: zzzAccounts.cookieEncrypted }).from(zzzAccounts).where(ownAccount(userId, id));
  if (!account) return { ok: false, error: ACCOUNT_NOT_FOUND };
  const problem = enabled ? redeemKeysProblem(account.cookieEncrypted) : null;
  if (problem) return { ok: false, error: problem };
  await db().update(zzzAccounts).set({ autoRedeem: enabled, updatedAt: new Date() }).where(ownAccount(userId, id));
  return { ok: true };
}

/** 改門檻時重設這一輪的提醒狀態 回傳有沒有找到自己的這個帳號 */
export async function setBatteryThreshold(userId: string, id: number, threshold: number | null): Promise<boolean> {
  const updated = await db()
    .update(zzzAccounts)
    .set({ batteryAlertThreshold: threshold, lastBatteryAlertAt: null, updatedAt: new Date() })
    .where(ownAccount(userId, id))
    .returning({ id: zzzAccounts.id });
  return updated.length > 0;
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
