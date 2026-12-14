// 介面沒有公開文件也還沒驗證 讀不到的欄位給 null

import { asRecord, createMissing, numberOf, text } from "@/core/json";
import { image } from "./image";
import { DAILY_LIMIT, DATA_NOT_PUBLIC, GEETEST, NOT_LOGGED_IN, TOO_FREQUENT } from "./retcodes";

export type HoyolabResult<T> = { ok: true; data: T } | { ok: false; retcode: number | null; message: string; cookieInvalid: boolean };

const COOKIE_INVALID_CODES = new Set(NOT_LOGGED_IN);

/** 常見的錯誤代碼給中文說明 不顯示 HoYoLAB 的英文原文 */
const GEETEST_HINT = "HoYoLAB 要求驗證碼：先到 HoYoLAB 網站打開戰績頁通過驗證，再回來重新整理";
const KNOWN_ERRORS: Record<number, string> = {
  [DAILY_LIMIT]: "HoYoLAB 今天的查詢次數已達上限，明天再試",
  [DATA_NOT_PUBLIC]: "資料沒有公開：到 HoYoLAB → 戰績 → 設定，打開對應的公開設定",
  [TOO_FREQUENT]: "HoYoLAB 說查詢太頻繁，過幾分鐘再試",
  ...Object.fromEntries(GEETEST.map((code) => [code, GEETEST_HINT])),
};

/** 回應裡的 retcode 格式不對時回 null */
function retcodeOf(json: unknown): number | null {
  const retcode = asRecord(json)?.retcode;
  return typeof retcode === "number" ? retcode : null;
}

export function interpretResponse(json: unknown): HoyolabResult<unknown> {
  const body = asRecord(json);
  const retcode = retcodeOf(json);
  const message = typeof body?.message === "string" ? body.message : "";

  if (retcode === 0) return { ok: true, data: body?.data ?? null };

  const cookieInvalid = retcode !== null && COOKIE_INVALID_CODES.has(retcode);
  const known = retcode === null ? undefined : KNOWN_ERRORS[retcode];
  return {
    ok: false,
    retcode,
    message: cookieInvalid
      ? `HoYoLAB cookie 已失效，請重新登入 hoyolab.com 後貼上新的 cookie（${retcode}：${message}）`
      : retcode === null
        ? typeof body?.localError === "string"
          ? body.localError
          : "HoYoLAB 回應格式和預期不同"
        : known
          ? `${known}（${retcode}）`
          : `HoYoLAB 回應錯誤（${retcode}：${message}）`,
    cookieInvalid,
  };
}

/** 成功時把 data 交給 parse 失敗原樣回傳 */
export function interpretWith<T>(json: unknown, parse: (data: unknown) => T): HoyolabResult<T> {
  const result = interpretResponse(json);
  return result.ok ? { ok: true, data: parse(result.data) } : result;
}

export type GameRole = { uid: string; nickname: string | null; region: string; regionName: string | null; level: number | null };

export function parseGameRoles(data: unknown): GameRole[] {
  const list = asRecord(data)?.list;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const role = asRecord(item);
    const uid = str(role?.game_uid);
    const region = str(role?.region);
    if (!uid || !region) return [];
    return [{ uid, nickname: str(role?.nickname), region, regionName: str(role?.region_name), level: numberOf(role?.level) }];
  });
}

/**
 * 戰績首頁 欄位依 genshin.py 的 ZZZUserStats 頭像是 in_game_avatar
 * 代理人是 avatar_num 邦布是 buddy_num 繩網信譽是 world_level_name
 */
export type ZzzIndex = {
  avatar: string | null;
  activeDays: number | null;
  agents: number | null;
  bangboos: number | null;
  achievements: number | null;
  reputation: string | null;
  missing: string[];
};

export function parseIndex(data: unknown): ZzzIndex {
  const missing = createMissing();
  const root = asRecord(data);
  const stats = asRecord(root?.stats);
  return {
    avatar: missing.need(image(root?.cur_head_icon_url), "cur_head_icon_url"),
    activeDays: missing.need(numberOf(stats?.active_days), "stats.active_days"),
    agents: missing.need(numberOf(stats?.avatar_num), "stats.avatar_num"),
    bangboos: missing.need(numberOf(stats?.buddy_num), "stats.buddy_num"),
    achievements: missing.need(numberOf(stats?.achievement_count), "stats.achievement_count"),
    reputation: missing.need(text(stats?.world_level_name), "stats.world_level_name"),
    missing: missing.sorted(),
  };
}

function str(value: unknown): string | null {
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "number") return String(value);
  return null;
}
