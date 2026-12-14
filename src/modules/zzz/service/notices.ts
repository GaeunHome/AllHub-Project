import "server-only";
import { notify } from "@/core/notify";

// 絕區零的通知都從這裡寄 只寄給帳號的擁有者
// service 不能 import 模組根目錄的 info.ts 模組 id 寫在這裡
const MODULE_ID = "zzz";

/** kind 是通知的種類 提醒偏好看它 */
type Notice = { kind: string; title: string; body: string; url: string };

export function notifyOwner(userId: string, notice: Notice): Promise<void> {
  return notify({ recipients: [userId], module: MODULE_ID, ...notice });
}
