import "server-only";
import { and, eq } from "drizzle-orm";
import { expireTags } from "@/core/cache";
import { db } from "@/core/db";
import { logError } from "@/core/errors";
import { notify } from "@/core/notify";
import { deleteExpired } from "@/core/retention/cleanup";
import { getStreams } from "../lib/api";
import type { EventSubSubscription, StreamEvent } from "../lib/eventsub";
import { twitchChannelUrl } from "../lib/urls";
import { twitchFollows, twitchStreamEvents, twitchStreamers } from "../data/schema";
import { twitchTags } from "./cache-tags";

// EventSub 送來的開台與關台 開台紀錄與通知追蹤的人


// service 不能 import 模組根目錄的 info.ts 模組 id 寫在這裡
const MODULE_ID = "twitch";

/** 開台通知送達時 Helix /streams 常常還查不到這場直播 */
const STREAM_LOOKUP_RETRIES = 2;
const STREAM_LOOKUP_DELAY_MS = 3000;

export type NotificationOptions = {
  /** 查直播資訊與推通知延到回應之後 route 傳 after 進來 預設立即執行 */
  defer?: (task: () => Promise<void>) => void;
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function handleNotification(
  messageId: string,
  subscription: EventSubSubscription,
  event: StreamEvent,
  { defer, sleep = wait }: NotificationOptions = {},
): Promise<void> {
  if (subscription.type !== "stream.online" && subscription.type !== "stream.offline") return;

  // 主播已經刪了但 Twitch 上的訂閱還沒刪掉時會收到 直接忽略
  const [tracked] = await db().select({ id: twitchStreamers.id }).from(twitchStreamers).where(eq(twitchStreamers.broadcasterId, event.broadcaster_user_id));
  if (!tracked) return;

  if (subscription.type === "stream.offline") return markOffline(tracked.id);

  // 先用 message_id 佔位去重 Twitch 重送時就不會重查或重複通知
  const [inserted] = await db()
    .insert(twitchStreamEvents)
    .values({
      messageId,
      broadcasterId: event.broadcaster_user_id,
      startedAt: event.started_at ? new Date(event.started_at) : undefined,
    })
    .onConflictDoNothing({ target: twitchStreamEvents.messageId })
    .returning({ id: twitchStreamEvents.id });
  if (!inserted) return;

  await db().update(twitchStreamers).set({ isLive: true }).where(eq(twitchStreamers.id, tracked.id));
  // webhook 寫入後下一個請求就要看到開台 不能先給舊的
  expireTags(twitchTags.events, twitchTags.streamers);

  const announce = async () => {
    try {
      await announceOnline(inserted.id, tracked.id, event, sleep);
    } catch (error) {
      logError("twitch", "開台通知失敗", error);
    }
  };
  if (defer) defer(announce);
  else await announce();
}

/** 關台只改直播中 不留紀錄也不通知 重送或本來就不是直播中時沒有寫入 不讓快取失效 */
async function markOffline(streamerId: number): Promise<void> {
  const updated = await db()
    .update(twitchStreamers)
    .set({ isLive: false })
    .where(and(eq(twitchStreamers.id, streamerId), eq(twitchStreamers.isLive, true)))
    .returning({ id: twitchStreamers.id });
  if (updated.length > 0) expireTags(twitchTags.streamers);
}

/**
 * 開台通知沒有標題和分類 要另外查 查不到才重試 也不影響紀錄與通知
 * 沒人要收通知時照樣補上直播資訊
 */
async function announceOnline(eventId: number, streamerId: number, event: StreamEvent, sleep: (ms: number) => Promise<void>): Promise<void> {
  let stream: { title: string; game_name: string } | undefined;
  for (let attempt = 0; attempt <= STREAM_LOOKUP_RETRIES && !stream; attempt++) {
    if (attempt > 0) await sleep(STREAM_LOOKUP_DELAY_MS);
    try {
      [stream] = await getStreams([event.broadcaster_user_id]);
    } catch (error) {
      // 丟錯通常是設定或權限問題 重試也不會好
      logError("twitch", "查詢直播資訊失敗", error);
      break;
    }
  }
  if (stream) {
    await db().update(twitchStreamEvents).set({ title: stream.title, category: stream.game_name }).where(eq(twitchStreamEvents.id, eventId));
    expireTags(twitchTags.events);
  }

  // 查完直播資訊才讀追蹤者 等待重試時改的通知開關也算數
  const followers = await db()
    .select({ userId: twitchFollows.userId })
    .from(twitchFollows)
    .where(and(eq(twitchFollows.streamerId, streamerId), eq(twitchFollows.notifyEnabled, true)));
  if (followers.length === 0) return;
  const lines = [stream?.title, stream?.game_name && `分類：${stream.game_name}`].filter((line): line is string => !!line);
  await notify({
    recipients: followers.map((follower) => follower.userId),
    module: MODULE_ID,
    kind: "stream_online",
    title: `${event.broadcaster_user_name} 開台了`,
    body: lines.join("\n"),
    url: twitchChannelUrl(event.broadcaster_user_login),
  });
}

/**
 * EventSub 只收 10 分鐘內的訊息
 * 刪舊紀錄不影響 message id 去重
 */
export async function cleanupStreamEvents(now = new Date()): Promise<string> {
  return deleteExpired(twitchStreamEvents.receivedAt, "開台紀錄", now);
}
