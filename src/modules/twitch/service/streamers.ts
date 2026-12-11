import "server-only";
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { takeCooldown } from "@/core/cooldown";
import { db } from "@/core/db";
import { missingTwitchEnv } from "@/core/env";
import { getUsersByLogin } from "../lib/api";
import { subscriptionsHealthy } from "../lib/subscriptions";
import { normalizeLogin } from "../lib/urls";
import { twitchFollows, twitchStreamEvents, twitchStreamers, type FollowedStreamer, type TwitchStreamer } from "../data/schema";
import { TwitchUserError } from "./errors";
import { deleteIfUnfollowed, deleteSubscriptionsOf, ensureSubscriptions, syncSubscriptions } from "./subscriptions";


/** 同步訂閱每人每分鐘只能按一次 按一次就要對每位主播呼叫 Twitch API */
const MANUAL_SYNC_COOLDOWN_MS = 60_000;

/** 還沒設定 Twitch 應用程式時直接說去哪裡設定 不要只顯示加入主播失敗 */
function requireTwitchSetup(): void {
  const missing = missingTwitchEnv();
  if (missing.includes("TWITCH_CLIENT_ID") || missing.includes("TWITCH_CLIENT_SECRET")) {
    throw new TwitchUserError("尚未設定 Twitch 應用程式：請到 Vercel 的環境變數加上 TWITCH_CLIENT_ID 與 TWITCH_CLIENT_SECRET，重新部署後再試");
  }
  if (missing.length > 0) throw new TwitchUserError(`Twitch 的環境變數還沒設定好：請到 Vercel 確認 ${missing.join("、")}，重新部署後再試`);
}

// 每個函式的 userId 都是從 session 拿到的登入者 只讀寫他自己的追蹤

/** 使用者追蹤的主播 直播中的排前面 */
export async function listFollowedStreamers(userId: string): Promise<FollowedStreamer[]> {
  return db()
    .select({ ...getTableColumns(twitchStreamers), notifyEnabled: twitchFollows.notifyEnabled })
    .from(twitchFollows)
    .innerJoin(twitchStreamers, eq(twitchStreamers.id, twitchFollows.streamerId))
    .where(eq(twitchFollows.userId, userId))
    .orderBy(desc(twitchStreamers.isLive), twitchStreamers.login);
}

/** 回傳有沒有找到自己的追蹤 關掉時開台照樣記錄 只是不通知這個人 */
export async function setStreamerNotify(userId: string, streamerId: number, enabled: boolean): Promise<boolean> {
  const updated = await db()
    .update(twitchFollows)
    .set({ notifyEnabled: enabled })
    .where(and(eq(twitchFollows.userId, userId), eq(twitchFollows.streamerId, streamerId)))
    .returning({ streamerId: twitchFollows.streamerId });
  return updated.length > 0;
}

/** 只列自己追蹤中主播的開台紀錄 別人追蹤誰不能從這裡看出來 */
export async function recentEvents(userId: string, limit = 20) {
  return db()
    .select({
      id: twitchStreamEvents.id,
      title: twitchStreamEvents.title,
      category: twitchStreamEvents.category,
      receivedAt: twitchStreamEvents.receivedAt,
      broadcasterId: twitchStreamEvents.broadcasterId,
      displayName: twitchStreamers.displayName,
      login: twitchStreamers.login,
      profileImageUrl: twitchStreamers.profileImageUrl,
    })
    .from(twitchStreamEvents)
    .innerJoin(twitchStreamers, eq(twitchStreamers.broadcasterId, twitchStreamEvents.broadcasterId))
    .innerJoin(twitchFollows, and(eq(twitchFollows.streamerId, twitchStreamers.id), eq(twitchFollows.userId, userId)))
    .orderBy(desc(twitchStreamEvents.receivedAt))
    .limit(limit);
}

export async function addStreamer(userId: string, input: string): Promise<TwitchStreamer> {
  const login = normalizeLogin(input);
  if (!/^[a-z0-9_]{3,25}$/.test(login)) throw new TwitchUserError("Twitch 帳號格式不正確（3–25 個英數字或底線）");
  requireTwitchSetup();

  const [user] = await getUsersByLogin([login]);
  if (!user) throw new TwitchUserError(`找不到 Twitch 帳號「${login}」`);

  const profile = { login: user.login, displayName: user.display_name, profileImageUrl: user.profile_image_url };
  const { streamer, followed } = await db().transaction(async (tx) => {
    // 同一位主播大家共用一列與一組訂閱 upsert 會鎖住這列到交易結束
    // 最後一位追蹤者同時取消時才不會把它刪掉
    const [row] = await tx
      .insert(twitchStreamers)
      .values({ broadcasterId: user.id, ...profile })
      .onConflictDoUpdate({ target: twitchStreamers.broadcasterId, set: profile })
      .returning();
    const [follow] = await tx.insert(twitchFollows).values({ userId, streamerId: row.id }).onConflictDoNothing().returning({ streamerId: twitchFollows.streamerId });
    return { streamer: row, followed: Boolean(follow) };
  });
  if (!followed) throw new TwitchUserError(`已經在追蹤「${user.display_name}」了`);

  // 第一次有人追蹤或之前失敗了才建訂閱 失敗時也保留主播並寫下原因
  // 例如本機沒有公開 HTTPS 之後排程 sync 會補建
  return subscriptionsHealthy(streamer) ? streamer : ensureSubscriptions(streamer, new Map());
}

/**
 * 只刪自己的追蹤 最後一位追蹤者取消時才刪主播與 Twitch 上的訂閱
 * 不是自己追蹤的主播沒有效果
 */
export async function removeStreamer(userId: string, streamerId: number): Promise<{ warning?: string }> {
  const orphan = await db().transaction(async (tx) => {
    // 鎖住主播 同時有人加追蹤時要等這裡決定刪不刪
    const [streamer] = await tx.select().from(twitchStreamers).where(eq(twitchStreamers.id, streamerId)).for("update");
    if (!streamer) return null;
    const removed = await tx
      .delete(twitchFollows)
      .where(and(eq(twitchFollows.userId, userId), eq(twitchFollows.streamerId, streamerId)))
      .returning({ streamerId: twitchFollows.streamerId });
    if (removed.length === 0) return null;
    return (await deleteIfUnfollowed(tx, streamerId)) ? streamer : null;
  });
  if (!orphan) return {};
  return (await deleteSubscriptionsOf(orphan)) ? {} : { warning: `已刪除「${orphan.displayName}」，但 Twitch 上的訂閱沒有刪掉（之後收到的通知會被忽略）` };
}

/**
 * 按同步訂閱時處理的是全站共用的訂閱 誰按都一樣
 * 回應只說他自己追蹤的主播 不透露全站的數量
 */
export async function syncSubscriptionsFor(userId: string, now = new Date()): Promise<string> {
  requireTwitchSetup();
  const wait = await takeCooldown("twitch:sync", userId, MANUAL_SYNC_COOLDOWN_MS, now);
  if (wait > 0) throw new TwitchUserError(`剛剛才同步過，請 ${wait} 秒後再試`);
  await syncSubscriptions();
  const mine = await listFollowedStreamers(userId);
  if (mine.length === 0) return "已同步。你還沒有追蹤任何主播";
  return `已同步你追蹤的 ${mine.length} 位主播，${mine.filter(subscriptionsHealthy).length} 位訂閱正常`;
}
