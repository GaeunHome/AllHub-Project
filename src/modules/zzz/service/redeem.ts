import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/core/db";
import { withAccountIds } from "../lib/cookie";
import { redeemCode } from "../lib/hoyolab";
import { normalizeRedeemCode, redeemCookieProblem } from "../lib/redeem";
import { zzzAccounts, zzzRedeemCodes } from "../data/schema";
import { pageAccount, type Outcome } from "./accounts";

/**
 * 手動輸入的兌換碼與結果都不存 log 只記 retcode
 * 帳號的 cookie 失效標記只看便箋與簽到 兌換失敗只回自己的錯誤
 */
export async function redeemCodeFor(userId: string, accountId: number, input: string): Promise<Outcome<{ message: string }>> {
  const normalized = normalizeRedeemCode(input);
  if (!normalized.ok) return { ok: false, error: normalized.error };
  const target = await pageAccount(userId, accountId);
  if (!target.ok) return { ok: false, error: target.message };
  // 送出時會用 lt 開頭的值補上 account_ 開頭的鍵 檢查也照補完的看
  const problem = redeemCookieProblem(withAccountIds(target.cookie));
  if (problem) return { ok: false, error: problem };

  const outcome = await redeemCode(target.cookie, target.account.uid, target.account.region, normalized.code);
  if (outcome.ok) return { ok: true, message: outcome.message };
  console.error("[zzz] 兌換失敗", accountId, `retcode ${outcome.retcode}`);
  return { ok: false, error: outcome.message };
}

/** 自動兌換試過的碼 新的在前 只列自己的帳號 */
export async function recentRedeems(userId: string, accountId: number, limit = 6): Promise<{ code: string; result: string; createdAt: Date }[]> {
  return db()
    .select({ code: zzzRedeemCodes.code, result: zzzRedeemCodes.result, createdAt: zzzRedeemCodes.createdAt })
    .from(zzzRedeemCodes)
    .innerJoin(zzzAccounts, eq(zzzRedeemCodes.accountId, zzzAccounts.id))
    .where(and(eq(zzzAccounts.id, accountId), eq(zzzAccounts.userId, userId)))
    .orderBy(desc(zzzRedeemCodes.createdAt), desc(zzzRedeemCodes.id))
    .limit(limit);
}
