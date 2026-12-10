import "server-only";
import { jsonResponse, withSession, type RouteGuard } from "@/core/api-route";
import { lookupWord } from "../../service/lookup";

// YouTube 觀看頁的查單字問這裡 模組之間不 import 只經自家的 API
// 只讀靜態的詞庫與自己的卡 不寫入

const GUARD: RouteGuard = { scope: "korean", failure: "暫時無法查詢", module: "korean" };

/** 字幕的一個詞 太長的不是一個詞 */
const QUERY_MAX_LENGTH = 40;

export const GET = (request: Request) =>
  withSession(GUARD, async (user) => {
    const query = new URL(request.url).searchParams.get("q") ?? "";
    if (query.trim() === "" || query.length > QUERY_MAX_LENGTH) return jsonResponse({ error: "要查的詞不正確" }, 400);
    return jsonResponse(await lookupWord(user.id, query));
  });
