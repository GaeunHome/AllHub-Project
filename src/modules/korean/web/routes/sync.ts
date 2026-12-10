import "server-only";
import { z } from "zod";
import { jsonResponse, withJsonBody, type RouteGuard } from "@/core/api-route";
import { expireTags } from "@/core/cache";
import { CARD_ID_MAX_LENGTH, PROGRESS_ITEM_MAX_LENGTH, SYNC_MAX_ANSWERS, SYNC_MAX_PROGRESS } from "../../lib/rules";
import { koreanTags } from "../../service/cache-tags";
import { syncStudy } from "../../service/sync";

// 作答與課的分數整批送來 頁面藏起來時要用 keepalive 送 送完不重繪複習頁 所以不用 Server Action
// 作答太多 不寫操作紀錄 使用者 id 一律來自 session body 裡的任何 user id 都不收

const GUARD: RouteGuard = { scope: "korean", failure: "暫時無法存檔", module: "korean" };

const answer = z.strictObject({
  card: z.string().min(1).max(CARD_ID_MAX_LENGTH),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  at: z.string().max(40),
});

const progress = z.strictObject({
  item: z.string().min(1).max(PROGRESS_ITEM_MAX_LENGTH),
  score: z.number().int().min(0).max(100),
  at: z.string().max(40),
});

// 只送作答的舊版畫面沒有 progress
const syncRequest = z.strictObject({ answers: z.array(answer).max(SYNC_MAX_ANSWERS).default([]), progress: z.array(progress).max(SYNC_MAX_PROGRESS).default([]) });

export const POST = (request: Request) =>
  withJsonBody(request, syncRequest, GUARD, async (user, batch) => {
    const result = await syncStudy(user.id, batch);
    // 文法課第一次及格時排進文法複習 也寫了卡片
    const tags = [...(result.saved > 0 || result.scheduled > 0 ? [koreanTags.cards] : []), ...(result.progress.saved > 0 ? [koreanTags.progress] : [])];
    if (tags.length > 0) expireTags(...tags, koreanTags.days, koreanTags.settings);
    return jsonResponse(result);
  });
