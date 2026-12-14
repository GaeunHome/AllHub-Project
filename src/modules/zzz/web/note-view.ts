import type { ZzzNote } from "../lib/responses";

/** done 是做完了 pending 是還要去處理 null 是讀不到 */
export type NoteItem = { label: string; value: string; detail?: string; state: "done" | "pending" | null };

const fraction = (value: number | null, max: number | null) => (value === null || max === null ? "—" : `${value}/${max}`);
const reached = (value: number | null, max: number | null): NoteItem["state"] => (value === null || max === null ? null : value >= max ? "done" : "pending");

/** 每週重置的倒數 一天以上寫天 一天內寫小時 */
function resetIn(seconds: number | null): string | undefined {
  if (seconds === null || seconds <= 0) return undefined;
  if (seconds >= 86_400) return `剩 ${Math.floor(seconds / 86_400)} 天重置`;
  if (seconds >= 3600) return `剩 ${Math.floor(seconds / 3600)} 小時重置`;
  return `剩 ${Math.max(1, Math.floor(seconds / 60))} 分鐘重置`;
}

const VIDEO_STORE: Record<NonNullable<ZzzNote["videoStore"]>, { value: string; state: NoteItem["state"] }> = {
  waiting: { value: "等待營業", state: "pending" },
  open: { value: "正在營業", state: "done" },
  settle: { value: "待結算", state: "pending" },
};

/** 電量另外畫 這裡是下面那一串 API 沒回的每週項目不列 */
export function noteItems(note: ZzzNote): NoteItem[] {
  const items: NoteItem[] = [
    { label: "今日活躍度", value: fraction(note.engagement, note.engagementMax), state: reached(note.engagement, note.engagementMax) },
    {
      label: "刮刮樂",
      value: note.scratchCard === null ? "—" : note.scratchCard === "done" ? "已完成" : "未完成",
      state: note.scratchCard === null ? null : note.scratchCard === "done" ? "done" : "pending",
    },
    { label: "錄影帶店經營", ...(note.videoStore ? VIDEO_STORE[note.videoStore] : { value: "—", state: null }) },
  ];
  if (note.bounty) items.push(withDetail({ label: "懸賞委託", value: fraction(note.bounty.done, note.bounty.total), state: reached(note.bounty.done, note.bounty.total) }, resetIn(note.bounty.refreshSeconds)));
  if (note.weekly) items.push(withDetail({ label: "麗都週記積分", value: fraction(note.weekly.points, note.weekly.max), state: reached(note.weekly.points, note.weekly.max) }, resetIn(note.weekly.refreshSeconds)));
  if (note.survey) items.push({ label: "調查點數", value: fraction(note.survey.points, note.survey.max), state: reached(note.survey.points, note.survey.max) });
  return items;
}

/** 倒數放在 value 與 state 之間 欄位順序跟畫面一樣 */
const withDetail = (item: NoteItem, detail: string | undefined): NoteItem => (detail ? { label: item.label, value: item.value, detail, state: item.state } : item);
