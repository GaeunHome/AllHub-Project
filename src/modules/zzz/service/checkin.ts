import "server-only";
import { cronDeadline, eachGroupBefore } from "@/core/concurrency";
import { db } from "@/core/db";
import { logError } from "@/core/errors";
import type { CronContext } from "@/core/module";
import { reportService } from "@/core/status";
import { fetchCheckinInfo, signIn } from "../lib/hoyolab";
import { cookieFlagOf } from "../lib/responses";
import { CHECKIN_PAGE } from "../lib/urls";
import { zzzAccounts, type ZzzAccount } from "../data/schema";
import {
  byHoyolabAccount,
  cookieOf,
  CRON_BUDGET_MS,
  hoyolabAccountKey,
  HOYOLAB_CONCURRENCY,
  isolate,
  listAccounts,
  ownAccount,
  setCookieInvalid,
  trackingAccountChanges,
  UNDECRYPTABLE,
  type AccountChanges,
  type Outcome,
} from "./accounts";
import { notifyOwner } from "./notices";
import { markLoginExpired, readWithRefresh } from "./refresh";

// 簽到不存紀錄 今天簽了沒與本月累計看 HoYoLAB 的 info

/** already 是今天已經簽過 排程不為這種結果發通知 */
type CheckinResult = Outcome<{ message: string; already?: boolean }>;

/** 簽到以 HoYoLAB 帳號為單位 登入過期時有 stoken 就先換新 */
export async function checkin(account: ZzzAccount, changes?: AccountChanges): Promise<CheckinResult> {
  const stored = await cookieOf(account, changes);
  if (stored === null) return { ok: false, error: UNDECRYPTABLE };
  const { result: info, expired, cookie } = await readWithRefresh(account, stored, fetchCheckinInfo, changes);
  if (expired) await markLoginExpired(account, changes);
  if (info.ok) await setCookieInvalid(account, false, changes);
  if (info.ok && info.data.isSigned) return { ok: true, message: "今天已經簽到過了", already: true };

  const outcome = await signIn(cookie);
  // 原始回應可能帶有帳號資料 只記 retcode
  if (outcome.result === "failed") console.error("[zzz] 簽到失敗", account.uid, `retcode ${outcome.retcode}`);
  if (!outcome.cookieInvalid) await reportService("zzz:checkin", outcome.result === "failed" ? outcome.message : null);
  const flag = cookieFlagOf({ ok: outcome.result !== "failed", cookieInvalid: outcome.cookieInvalid });
  if (flag !== null) await setCookieInvalid(account, flag, changes);
  if (outcome.result === "failed") return { ok: false, error: outcome.message };
  return { ok: true, message: outcome.message, already: outcome.result === "already" };
}

/** accountChanged 讓 Server Action 只在標記改了時讓帳號的快取失效 */
export async function checkinAccount(userId: string, id: number): Promise<CheckinResult & { accountChanged: boolean }> {
  const [account] = await db().select().from(zzzAccounts).where(ownAccount(userId, id));
  if (!account) return { ok: false, error: "找不到這個帳號", accountChanged: false };
  const changes: AccountChanges = { changed: false };
  return { ...(await checkin(account, changes)), accountChanged: changes.changed };
}

/** 時間不夠時沒輪到的 HoYoLAB 帳號留給下一輪 */
export async function checkinAll(context?: CronContext): Promise<string> {
  const accounts = await listAccounts();
  if (accounts.length === 0) return "沒有連結的帳號";
  const deadline = cronDeadline(CRON_BUDGET_MS, context);
  const groups = byHoyolabAccount(accounts);

  const seen = new Map<string, CheckinResult>();
  await trackingAccountChanges((changes) =>
    eachGroupBefore(deadline, groups, HOYOLAB_CONCURRENCY, async (account) => {
      // 同一個人同一個 HoYoLAB 帳號只送一次簽到 其餘角色沿用結果
      const key = hoyolabAccountKey(account);
      if (!seen.has(key)) seen.set(key, await isolate(account, () => checkin(account, changes)));
    }),
  );

  // 照角色的順序列 沒輪到的不列
  const byOwner = new Map<string, { lines: string[]; results: CheckinResult[] }>();
  for (const account of accounts) {
    const result = seen.get(hoyolabAccountKey(account));
    if (!result) continue;
    const owner = byOwner.get(account.userId) ?? { lines: [], results: [] };
    owner.lines.push(`${account.nickname ?? account.uid}：${result.ok ? result.message : `失敗 — ${result.error}`}`);
    owner.results.push(result);
    byOwner.set(account.userId, owner);
  }

  // 每個擁有者只收到自己帳號的結果 全都是今天已簽過的人不通知
  for (const [userId, owner] of byOwner) {
    if (owner.results.every((r) => r.ok && r.already)) continue;
    const failed = owner.results.some((r) => !r.ok);
    try {
      await notifyOwner(userId, { kind: "checkin", title: failed ? "絕區零簽到：有失敗" : "絕區零簽到完成", body: owner.lines.join("\n"), url: CHECKIN_PAGE });
    } catch (error) {
      logError("zzz", "簽到通知失敗", error);
    }
  }
  // 摘要會顯示在站長的系統狀態頁 不寫成員的遊戲暱稱
  const failed = [...seen.values()].filter((result) => !result.ok).length;
  const left = groups.length - seen.size;
  return [
    `處理 ${seen.size} 個 HoYoLAB 帳號`,
    failed > 0 ? `${failed} 個失敗` : null,
    left > 0 ? `超過時間，剩 ${left} 個 HoYoLAB 帳號沒輪到，今天簽到失敗` : null,
  ]
    .filter(Boolean)
    .join("，");
}
