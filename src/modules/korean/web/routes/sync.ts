import "server-only";
import { z } from "zod";
import { jsonResponse, withJsonBody, type RouteGuard } from "@/core/api-route";
import { expireTags } from "@/core/cache";
import { CARD_ID_MAX_LENGTH, SYNC_MAX_ANSWERS } from "../../lib/rules";
import { koreanTags } from "../../service/cache-tags";
import { syncAnswers } from "../../service/sync";

// 作答整批送來 頁面藏起來時要用 keepalive 送 送完不重繪複習頁 所以不用 Server Action
// 作答太多 不寫操作紀錄 使用者 id 一律來自 session body 裡的任何 user id 都不收

const GUARD: RouteGuard = { scope: "korean", failure: "暫時無法存檔", module: "korean" };

const answer = z.strictObject({
  card: z.string().min(1).max(CARD_ID_MAX_LENGTH),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  at: z.string().max(40),
});

const syncRequest = z.strictObject({ answers: z.array(answer).max(SYNC_MAX_ANSWERS) });

export const POST = (request: Request) =>
  withJsonBody(request, syncRequest, GUARD, async (user, { answers }) => {
    const result = await syncAnswers(user.id, answers);
    if (result.saved > 0) expireTags(koreanTags.cards, koreanTags.days, koreanTags.settings);
    return jsonResponse(result);
  });
