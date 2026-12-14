import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { sendOrRelease } from "@/core/claim";
import { cronDeadline, eachGroupBefore } from "@/core/concurrency";
import { db } from "@/core/db";
import type { CronContext } from "@/core/module";
import { reportService } from "@/core/status";
import { batteryAlertAction, batteryFullAt, batteryFullText, batteryThreshold } from "../lib/battery";
import { fetchNote } from "../lib/hoyolab";
import { cookieFlagOf, type HoyolabResult, type ZzzNote } from "../lib/responses";
import { accountHref } from "../lib/urls";
import { zzzAccounts, type ZzzAccount } from "../data/schema";
import {
  byHoyolabAccount,
  cookieOf,
  CRON_BUDGET_MS,
  HOYOLAB_CONCURRENCY,
  isolate,
  listAccounts,
  setCookieInvalid,
  trackingAccountChanges,
  UNDECRYPTABLE,
  type AccountChanges,
  type Outcome,
} from "./accounts";
import { notifyOwner } from "./notices";
import { markLoginExpired, readWithRefresh } from "./refresh";

/**
 * 排程用的即時便箋 跟頁面不同 讀完就寫回 cookie 失效標記
 * 登入過期時有 stoken 就先換新 換新也失敗才標失效並通知
 */
export async function getNote(account: ZzzAccount, changes?: AccountChanges): Promise<HoyolabResult<ZzzNote>> {
  const cookie = await cookieOf(account, changes);
  if (cookie === null) return { ok: false, retcode: null, message: UNDECRYPTABLE, cookieInvalid: true };
  const { result, expired } = await readWithRefresh(account, cookie, (fresh) => fetchNote(fresh, account.uid, account.region), changes);
  if (expired) await markLoginExpired(account, changes);
  else {
    const flag = cookieFlagOf(result);
    if (flag !== null) await setCookieInvalid(account, flag, changes);
  }
  return result;
}

/** 每兩小時一次 時間不夠時沒輪到的帳號留給下一輪 */
export async function checkBatteryAll(now = new Date(), context?: CronContext): Promise<string> {
  const accounts = await listAccounts();
  if (accounts.length === 0) return "沒有連結的帳號";
  const deadline = cronDeadline(CRON_BUDGET_MS, context);
  let failed = 0;

  const left = await trackingAccountChanges((changes) =>
    eachGroupBefore(deadline, byHoyolabAccount(accounts), HOYOLAB_CONCURRENCY, async (account) => {
      const result = await isolate(account, () => checkBattery(account, now, changes));
      if (!result.ok) failed += 1;
    }),
  );
  // 摘要會顯示在站長的系統狀態頁 不寫成員的遊戲暱稱與電量
  return [
    `查詢 ${accounts.length - left.length} 個帳號`,
    failed > 0 ? `${failed} 個失敗` : null,
    left.length > 0 ? `超過時間，剩 ${left.length} 個帳號沒輪到，這一輪讀不到便箋` : null,
  ]
    .filter(Boolean)
    .join("，");
}

async function checkBattery(account: ZzzAccount, now: Date, changes: AccountChanges): Promise<Outcome> {
  const note = await getNote(account, changes);
  // 使用者自己的 cookie 失效不算服務有問題
  if (note.ok) await reportService("zzz:note", null);
  else if (!note.cookieInvalid) await reportService("zzz:note", note.message);
  if (!note.ok) return { ok: false, error: note.message };

  const action = batteryAlertAction(note.data, account.batteryAlertThreshold, account.lastBatteryAlertAt !== null);
  // 提醒的狀態只有這個排程自己讀 快取都沒讀它 寫了也不讓帳號的快取失效
  if (action === "alert") await alertBattery(account, note.data, now);
  if (action === "reset") await db().update(zzzAccounts).set({ lastBatteryAlertAt: null }).where(eq(zzzAccounts.id, account.id));
  return { ok: true };
}

/**
 * 先用條件式 update 認領這一輪 同一小時重送的排程只有一個認領得到
 * 通知寫不進去就退回認領 下一次排程再通知
 */
async function alertBattery(account: ZzzAccount, note: ZzzNote, now: Date): Promise<void> {
  const claimed = await db()
    .update(zzzAccounts)
    .set({ lastBatteryAlertAt: now })
    .where(and(eq(zzzAccounts.id, account.id), isNull(zzzAccounts.lastBatteryAlertAt)))
    .returning({ id: zzzAccounts.id });
  if (claimed.length === 0) return;
  const fullText = batteryFullText(note, batteryFullAt(note, now, now), now);
  await sendOrRelease(
    () =>
      notifyOwner(account.userId, {
        kind: "battery",
        title: `${account.nickname ?? account.uid} 的電量快滿了`,
        body: [`電量 ${note.battery}/${note.batteryMax ?? "—"}（門檻 ${batteryThreshold(note, account.batteryAlertThreshold)}）`, fullText].filter(Boolean).join("\n"),
        url: accountHref(account.id),
      }),
    () =>
      db()
        .update(zzzAccounts)
        .set({ lastBatteryAlertAt: null })
        .where(and(eq(zzzAccounts.id, account.id), eq(zzzAccounts.lastBatteryAlertAt, now))),
    { module: "zzz", what: "退回電量提醒的認領失敗" },
  );
}
