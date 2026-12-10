import type { UserRole } from "../db/schema";
import { taipeiDayOffset } from "../time";
import type { StatusTone } from "../ui/status-chip";
import type { CronView, ServiceView } from "./status-view";

// 管理頁畫面要的算法 不碰資料庫 使用者表格在瀏覽器裡也用

/** 系統狀態的燈號 還沒有紀錄是灰色的 idle */
export type StateTone = StatusTone | "idle";

// 紅色的是失敗 黃色的是太久沒跑 上次的結果可能還是成功的
// 系統狀態頁的燈號 管理頁的格子與提示列都照這張表
const STATE_TONES: Record<ServiceView["state"] | CronView["state"], StateTone> = {
  problem: "danger",
  failed: "danger",
  warning: "danger",
  stale: "warning",
  ok: "success",
  none: "idle",
};

/** 認不得的狀態跟還沒有紀錄一樣不算異常 */
export function stateTone({ state }: { state: string }): StateTone {
  return Object.hasOwn(STATE_TONES, state) ? STATE_TONES[state as keyof typeof STATE_TONES] : "idle";
}

/** 有問題時是紅或黃 沒問題是 null */
export function issueTone(view: { state: string }): "danger" | "warning" | null {
  const tone = stateTone(view);
  return tone === "danger" || tone === "warning" ? tone : null;
}

/** 還沒有紀錄的跟系統狀態頁的總覽一樣不算異常 */
export function statusTile(views: readonly { state: string }[]): { normal: number; total: number; problems: number; tone: StatusTone } {
  const tones = views.map(issueTone);
  const danger = tones.filter((tone) => tone === "danger").length;
  const problems = tones.filter((tone) => tone !== null).length;
  const tone = danger > 0 ? "danger" : problems > 0 ? "warning" : "success";
  return { normal: views.length - problems, total: views.length, problems, tone };
}

/** 有效邀請裡最早到期的是台北日曆上的幾天後 今天到期是 0 */
export function nearestExpiryDays(expiries: readonly Date[], now: Date): number | null {
  if (expiries.length === 0) return null;
  return Math.min(...expiries.map((date) => taipeiDayOffset(date, now)));
}

export type AccessCount = { allowed: number; total: number };

/** 只算現在還有的功能 已經拿掉的模組留在資料表裡也不影響 站長一律全部 */
export function moduleAccessCount(role: UserRole, deniedIds: readonly string[], moduleIds: readonly string[]): AccessCount {
  if (role === "owner") return { allowed: moduleIds.length, total: moduleIds.length };
  const denied = new Set(deniedIds);
  return { allowed: moduleIds.filter((id) => !denied.has(id)).length, total: moduleIds.length };
}

export function moduleAccessLabel({ allowed, total }: AccessCount): string {
  if (allowed === total) return "全部";
  if (allowed === 0) return "沒有";
  return `${allowed} / ${total}`;
}

export type UserFilter = "all" | "members" | "disabled";

export const USER_FILTERS: readonly { id: UserFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "members", label: "成員" },
  { id: "disabled", label: "停用" },
];

type Filterable = { username: string; nickname: string | null; role: UserRole; disabled: boolean };

const FILTERS: Record<UserFilter, (row: Filterable) => boolean> = {
  all: () => true,
  // 成員是還在用的人 停用的另外一組
  members: (row) => row.role === "member" && !row.disabled,
  disabled: (row) => row.disabled,
};

/** 人數很少 搜尋與篩選都在瀏覽器裡做 暱稱與帳號都比對 */
export function filterUsers<T extends Filterable>(rows: readonly T[], filter: UserFilter, query: string): T[] {
  const needle = query.trim().toLowerCase();
  return rows.filter((row) => FILTERS[filter](row) && (needle === "" || [row.username, row.nickname ?? ""].some((text) => text.toLowerCase().includes(needle))));
}
