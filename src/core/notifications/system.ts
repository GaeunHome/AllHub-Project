import type { NotificationModule } from "./notification-summary";

/**
 * core 自己發的通知 例如排程失敗 模組清單裡沒有 所以在這裡補上名稱與圖示
 * 只寄給站長 提醒方式的開關也只列給站長
 */
export const SYSTEM_NOTIFICATIONS = { id: "system", name: "系統狀態", icon: "/icons/ui/heart-pulse.svg", href: "/admin/status" } satisfies NotificationModule;

/** 這個人的通知頁篩選與提醒方式要列哪些來源 */
export const notificationSourcesFor = <T extends NotificationModule>(modules: readonly T[], role: "owner" | "member"): (T | typeof SYSTEM_NOTIFICATIONS)[] => (role === "owner" ? [...modules, SYSTEM_NOTIFICATIONS] : [...modules]);
