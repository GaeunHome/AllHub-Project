import "server-only";
import { z } from "zod";
import { jsonResponse, withJsonBody, type RouteGuard } from "@/core/api-route";
import { expireTags } from "@/core/cache";
import { CARD_ID_MAX_LENGTH } from "../../lib/rules";
import { koreanTags } from "../../service/cache-tags";
import { addReviewCard } from "../../service/lookup";

// YouTube 觀看頁查到的單字加進單字複習 模組之間不 import 只經自家的 API
// 使用者 id 一律來自 session body 只收卡片 id

const GUARD: RouteGuard = { scope: "korean", failure: "暫時無法加進單字複習", module: "korean" };

const addRequest = z.strictObject({ card: z.string().min(1).max(CARD_ID_MAX_LENGTH) });

export const POST = (request: Request) =>
  withJsonBody(request, addRequest, GUARD, async (user, { card }) => {
    const result = await addReviewCard(user.id, card);
    if (result === "unknown") return jsonResponse({ error: "詞庫裡沒有這個單字" }, 400);
    if (result === "added") expireTags(koreanTags.cards);
    return jsonResponse({ status: result });
  });
