import "server-only";
import { and, eq } from "drizzle-orm";
import { reencryptEach } from "@/core/crypto";
import { db } from "@/core/db";
import { zzzAccounts } from "../data/schema";
import { trackingAccountChanges } from "./accounts";

/** 換金鑰後把舊金鑰加密的 cookie 改用目前金鑰 擁有者停用的也處理 移除舊金鑰前要全部換好 */
export async function reencryptCookies(): Promise<string> {
  const accounts = await db().select().from(zzzAccounts).orderBy(zzzAccounts.id);
  if (accounts.length === 0) return "沒有連結的帳號";

  const { reencrypted, failed } = await trackingAccountChanges((changes) =>
    reencryptEach(accounts, {
      ciphertext: (account) => account.cookieEncrypted,
      // 只在密文沒變時寫回 期間重新連結的新 cookie 不能被舊的蓋掉
      write: async (account, cookieEncrypted) => {
        const updated = await db()
          .update(zzzAccounts)
          .set({ cookieEncrypted })
          .where(and(eq(zzzAccounts.id, account.id), eq(zzzAccounts.cookieEncrypted, account.cookieEncrypted)))
          .returning({ id: zzzAccounts.id });
        if (updated.length > 0) changes.changed = true;
        return updated.length > 0;
      },
      log: { module: "zzz", what: "cookie 重新加密失敗", context: (account) => account.uid },
    }),
  );
  return `${accounts.length} 筆 cookie，重新加密 ${reencrypted} 筆${failed ? `（${failed} 筆失敗，詳見伺服器 log）` : ""}`;
}
