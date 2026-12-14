import "server-only";
import { logMissing } from "@/core/json";
import { canRefresh } from "../lib/cookie";
import { fetchIndex } from "../lib/hoyolab";
import type { HoyolabResult, ZzzIndex } from "../lib/responses";
import { isLoginExpired } from "../lib/retcodes";
import { pageAccount } from "./accounts";

// 頁面向 HoYoLAB 讀的資料 只讀不寫 cached.ts 包上快取 失效標記由頁面在回應後寫回

/**
 * 讀不到時只在那一塊寫原因
 * loginExpired 是登入過期但有 stoken 頁面在回應後換新 這一塊請使用者重新整理
 */
export type PageFailure = { ok: false; message: string; loginExpired: boolean };

const REFRESHING = "HoYoLAB 的登入過期了，正在自動換新，過幾秒重新整理就好";

/** 有 stoken 時不標失效 改成在回應後換新 */
export function failure(result: Extract<HoyolabResult<unknown>, { ok: false }>, cookie: string): PageFailure {
  const loginExpired = isLoginExpired(result) && canRefresh(cookie);
  return { ok: false, message: loginExpired ? REFRESHING : result.message, loginExpired };
}

type Index = Omit<ZzzIndex, "missing">;

/**
 * 戰績首頁 目前只有它向 HoYoLAB 讀 所以 cookie 失效標記看它
 * fetchedAt 是查詢的時間 畫面寫幾點更新
 */
export type IndexFetch = { ok: true; index: Index; fetchedAt: Date; cookieInvalid: false } | (PageFailure & { cookieInvalid: boolean });

/** 回應原文可能帶有帳號資料 log 只記 retcode 與缺少的欄位名稱 */
export async function indexFor(userId: string, accountId: number): Promise<IndexFetch> {
  const target = await pageAccount(userId, accountId);
  if (!target.ok) return { ...target, loginExpired: false };
  const result = await fetchIndex(target.cookie, target.account.uid, target.account.region);
  const fetchedAt = new Date();
  if (!result.ok) {
    console.error("[zzz] 讀取戰績首頁失敗", accountId, `retcode ${result.retcode}`);
    const failed = failure(result, target.cookie);
    return { ...failed, cookieInvalid: !failed.loginExpired && result.cookieInvalid };
  }
  const { missing, ...index } = result.data;
  logMissing("zzz", "戰績首頁", missing, accountId);
  return { ok: true, index, fetchedAt, cookieInvalid: false };
}
