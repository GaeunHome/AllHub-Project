import "server-only";
import { count, eq, or } from "drizzle-orm";
import { expireTags } from "@/core/cache";
import { db, type Executor } from "@/core/db";
import { logError } from "@/core/errors";
import { trackService } from "@/core/status";
import { TwitchApiError, createSubscription, deleteSubscription, eventSubCallbackUrl, listSubscriptions, type StreamEventType } from "../lib/api";
import type { EventSubSubscription } from "../lib/eventsub";
import { subscriptionFailure, subscriptionsHealthy } from "../lib/subscriptions";
import { twitchFollows, twitchStreamers, type TwitchStreamer } from "../data/schema";
import { twitchTags } from "./cache-tags";

// 主播的 EventSub 訂閱 開台與關台兩種 追蹤與排程共用


const EVENT_TYPES: StreamEventType[] = ["stream.online", "stream.offline"];

/** 不是這些狀態的訂閱不會再收到通知 同步時刪掉重建 */
const HEALTHY_STATUSES = new Set(["enabled", "webhook_callback_verification_pending"]);

/**
 * 回傳是否都刪掉了 主播已經從資料庫刪除
 * 刪訂閱失敗留下的孤兒訂閱 送來的通知會被 handleNotification 忽略
 */
export async function deleteSubscriptionsOf(streamer: TwitchStreamer): Promise<boolean> {
  let failed = false;
  for (const subscriptionId of [streamer.onlineSubscriptionId, streamer.offlineSubscriptionId]) {
    if (!subscriptionId) continue;
    try {
      await deleteSubscription(subscriptionId);
    } catch (error) {
      // Twitch 那邊已經不存在就當作刪除成功
      if (error instanceof TwitchApiError && error.status === 404) continue;
      failed = true;
      logError("twitch", "刪除訂閱失敗", error, subscriptionId);
    }
  }
  return !failed;
}

/**
 * existing 的 key 是 type:broadcasterId
 * 用主播對應不用存的 id 遺失時才不會重複建立收到 409
 */
export async function ensureSubscriptions(streamer: TwitchStreamer, existing: Map<string, EventSubSubscription>): Promise<TwitchStreamer> {
  const ids: Partial<Record<StreamEventType, string | null>> = {};
  const statuses: string[] = [];

  for (const type of EVENT_TYPES) {
    let subscription = existing.get(`${type}:${streamer.broadcasterId}`);
    try {
      if (subscription && !HEALTHY_STATUSES.has(subscription.status)) {
        await deleteSubscription(subscription.id);
        subscription = undefined;
      }
      subscription ??= await createSubscription(type, streamer.broadcasterId);
      ids[type] = subscription.id;
      statuses.push(subscription.status);
    } catch (error) {
      ids[type] = null;
      statuses.push(subscriptionFailure(error));
      logError("twitch", "建立訂閱失敗", error, type, streamer.broadcasterId);
    }
  }

  const fields = {
    onlineSubscriptionId: ids["stream.online"],
    offlineSubscriptionId: ids["stream.offline"],
    subscriptionStatus: [...new Set(statuses)].join("；"),
  };
  // 每天的排程與同步訂閱會對每位主播跑一次 大多數都沒變 沒變就不寫
  if (fields.onlineSubscriptionId === streamer.onlineSubscriptionId && fields.offlineSubscriptionId === streamer.offlineSubscriptionId && fields.subscriptionStatus === streamer.subscriptionStatus) {
    return streamer;
  }
  const [updated] = await db().update(twitchStreamers).set(fields).where(eq(twitchStreamers.id, streamer.id)).returning();
  return updated;
}

/**
 * 對照 Twitch 上的訂閱清單更新狀態 缺的或壞掉的重建
 * 沒人追蹤的主播連同訂閱一起刪掉 例如最後一位追蹤者刪了帳號
 */
export function syncSubscriptions(): Promise<string> {
  return trackService("twitch:eventsub", syncAllSubscriptions);
}

async function syncAllSubscriptions(): Promise<string> {
  const subscriptions = await listSubscriptions();
  const callback = eventSubCallbackUrl();
  const existing = new Map(
    subscriptions
      // 開發與正式共用同一個 Twitch 應用程式時 別的環境建的訂閱不會送到這裡
      .filter((s) => s.condition?.broadcaster_user_id && s.transport?.callback === callback)
      .map((s) => [`${s.type}:${s.condition!.broadcaster_user_id}`, s] as const),
  );

  const streamers = await db()
    .select({ streamer: twitchStreamers, followers: count(twitchFollows.userId) })
    .from(twitchStreamers)
    .leftJoin(twitchFollows, eq(twitchFollows.streamerId, twitchStreamers.id))
    .groupBy(twitchStreamers.id)
    .orderBy(twitchStreamers.login);
  let healthy = 0;
  let removed = 0;
  for (const { streamer, followers } of streamers) {
    if (followers === 0) {
      if (await removeUnfollowed(streamer)) removed++;
      continue;
    }
    const updated = await ensureSubscriptions(streamer, existing);
    if (subscriptionsHealthy(updated)) healthy++;
  }
  const kept = streamers.length - removed;
  return `${kept} 位主播，${healthy} 位訂閱正常；Twitch 上共 ${subscriptions.length} 個訂閱${removed ? `；刪除 ${removed} 位沒有人追蹤的主播` : ""}`;
}

/** 呼叫的交易要先鎖住主播 數完到刪掉之間才不會有人加追蹤 */
export async function deleteIfUnfollowed(tx: Executor, streamerId: number): Promise<boolean> {
  const [{ followers }] = await tx.select({ followers: count() }).from(twitchFollows).where(eq(twitchFollows.streamerId, streamerId));
  if (followers > 0) return false;
  await tx.delete(twitchStreamers).where(eq(twitchStreamers.id, streamerId));
  return true;
}

/** 刪除前在交易裡再確認一次沒人追蹤 剛好有人加追蹤就留著 */
async function removeUnfollowed(streamer: TwitchStreamer): Promise<boolean> {
  const deleted = await db().transaction(async (tx) => {
    const [locked] = await tx.select({ id: twitchStreamers.id }).from(twitchStreamers).where(eq(twitchStreamers.id, streamer.id)).for("update");
    return locked ? deleteIfUnfollowed(tx, streamer.id) : false;
  });
  if (deleted) await deleteSubscriptionsOf(streamer);
  return deleted;
}

export async function handleRevocation(subscription: EventSubSubscription): Promise<void> {
  const column = subscription.type === "stream.online" ? "onlineSubscriptionId" : "offlineSubscriptionId";
  const updated = await db()
    .update(twitchStreamers)
    .set({ [column]: null, subscriptionStatus: `訂閱已被撤銷：${subscription.status}` })
    .where(or(eq(twitchStreamers.onlineSubscriptionId, subscription.id), eq(twitchStreamers.offlineSubscriptionId, subscription.id)))
    .returning({ id: twitchStreamers.id });
  if (updated.length > 0) expireTags(twitchTags.streamers);
}
