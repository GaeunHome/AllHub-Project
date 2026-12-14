// 介面沒有公開文件也還沒驗證 讀不到的欄位給 null

import { asRecord, boolOf, createMissing, numberOf, text } from "@/core/json";
import { image } from "./image";
import { ALREADY_SIGNED, DAILY_LIMIT, DATA_NOT_PUBLIC, GEETEST, NOT_LOGGED_IN, TOO_FREQUENT } from "./retcodes";

export type HoyolabResult<T> = { ok: true; data: T } | { ok: false; retcode: number | null; message: string; cookieInvalid: boolean };

/**
 * 讀完之後 cookie 失效標記要改成什麼 null 是不動
 * 連不上這類失敗看不出 cookie 好壞 清掉的話換新又被拒時會再寄一次通知
 */
export function cookieFlagOf(result: { ok: boolean; cookieInvalid?: boolean }): boolean | null {
  if (result.ok) return false;
  return result.cookieInvalid === true ? true : null;
}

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

/**
 * 即時便箋 欄位依 genshin.py 的 ZZZNotes 電量是 energy 活躍度是 vitality
 * 每週的項目不一定有 沒有就是 null 不算少了欄位
 */
export type ZzzNote = {
  battery: number | null;
  batteryMax: number | null;
  /** 距離電量回滿的秒數 */
  batteryRecoverSeconds: number | null;
  engagement: number | null;
  engagementMax: number | null;
  scratchCard: "done" | "pending" | null;
  videoStore: "waiting" | "open" | "settle" | null;
  bounty: { done: number | null; total: number | null; refreshSeconds: number | null } | null;
  weekly: { points: number | null; max: number | null; refreshSeconds: number | null } | null;
  survey: { points: number | null; max: number | null } | null;
  /** 認不得的狀態 欄位路徑加值 只給 log 用 */
  unknown: string[];
  missing: string[];
};

const SCRATCH: Record<string, ZzzNote["scratchCard"]> = { CardSignDone: "done", CardSignNo: "pending" };
const VIDEO_STORE: Record<string, ZzzNote["videoStore"]> = { SaleStateNo: "waiting", SaleStateDoing: "open", SaleStateDone: "settle" };

export function parseNote(data: unknown): ZzzNote {
  const missing = createMissing();
  const unknown: string[] = [];
  // 用 Object.hasOwn 比對 toString 這類名稱才不會對到原型上的東西
  const known = <T>(table: Record<string, T>, value: string | null, path: string): T | null => {
    if (value === null) return null;
    if (Object.hasOwn(table, value)) return table[value];
    unknown.push(`${path} ${value}`);
    return null;
  };
  const root = asRecord(data);
  const energy = asRecord(root?.energy);
  const progress = asRecord(energy?.progress);
  const vitality = asRecord(root?.vitality);
  const cardSign = missing.need(text(root?.card_sign), "card_sign");
  const saleState = missing.need(text(asRecord(root?.vhs_sale)?.sale_state), "vhs_sale.sale_state");
  const bounty = asRecord(root?.bounty_commission);
  const weekly = asRecord(root?.weekly_task);
  const survey = asRecord(root?.survey_points);
  return {
    battery: missing.need(numberOf(progress?.current), "energy.progress.current"),
    batteryMax: missing.need(numberOf(progress?.max), "energy.progress.max"),
    batteryRecoverSeconds: missing.need(numberOf(energy?.restore), "energy.restore"),
    engagement: missing.need(numberOf(vitality?.current), "vitality.current"),
    engagementMax: missing.need(numberOf(vitality?.max), "vitality.max"),
    scratchCard: known(SCRATCH, cardSign, "card_sign"),
    videoStore: known(VIDEO_STORE, saleState, "vhs_sale.sale_state"),
    bounty: bounty && { done: numberOf(bounty.num), total: numberOf(bounty.total), refreshSeconds: numberOf(bounty.refresh_time) },
    weekly: weekly && { points: numberOf(weekly.cur_point), max: numberOf(weekly.max_point), refreshSeconds: numberOf(weekly.refresh_time) },
    survey: survey && { points: numberOf(survey.num), max: numberOf(survey.total) },
    unknown,
    missing: missing.sorted(),
  };
}

export type CheckinInfo = { isSigned: boolean | null; totalSignDay: number | null };

export function parseCheckinInfo(data: unknown): CheckinInfo {
  const info = asRecord(data);
  return { isSigned: boolOf(info?.is_sign), totalSignDay: numberOf(info?.total_sign_day) };
}

/** 簽到頁這個月每天的獎勵 第幾格就是第幾天 */
export type CheckinAward = { name: string | null; icon: string | null; count: number | null };
export type CheckinRewards = { month: number | null; awards: CheckinAward[]; missing: string[] };

export function parseCheckinHome(data: unknown): CheckinRewards {
  const missing = createMissing();
  const root = asRecord(data);
  const awards = missing.list(root, "awards", "awards").map((item) => {
    const award = asRecord(item);
    return { name: text(award?.name), icon: image(award?.icon), count: numberOf(award?.cnt) };
  });
  return { month: numberOf(root?.month), awards, missing: missing.sorted() };
}

/** retcode 只給 log 用 回應原文可能帶有帳號資料 */
export type CheckinOutcome = { result: "success" | "already" | "failed"; message: string; cookieInvalid: boolean; retcode: number | null };

export function interpretSign(json: unknown): CheckinOutcome {
  const response = interpretResponse(json);
  const retcode = retcodeOf(json);
  if (!response.ok) {
    if (response.retcode === ALREADY_SIGNED) return { result: "already", message: "今天已經簽到過了", cookieInvalid: false, retcode };
    return { result: "failed", message: response.message, cookieInvalid: response.cookieInvalid, retcode };
  }
  // 被風控要求驗證碼時 retcode 仍是 0 要看 gt_result
  if (asRecord(asRecord(response.data)?.gt_result)?.is_risk === true) {
    return { result: "failed", message: "HoYoLAB 要求驗證碼，請到 HoYoLAB 網站手動簽到一次", cookieInvalid: false, retcode };
  }
  return { result: "success", message: "簽到成功", cookieInvalid: false, retcode };
}

function str(value: unknown): string | null {
  if (typeof value === "string" && value !== "") return value;
  if (typeof value === "number") return String(value);
  return null;
}
