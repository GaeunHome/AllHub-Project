import { requireSession, usableModules } from "../auth";
import { pushKeys } from "../env";
import type { NotificationModule } from "./notification-summary";
import { AlertSettingsHelp, AlertSwitchTable, BrowserPermissionNotice, NotificationSettings } from "./settings";
import { notificationSourcesFor } from "./system";

// 提醒方式只列這個人能用的模組 要讀資料庫 所以在伺服器挑好再交給瀏覽器的開關
// 站長另外有系統狀態 成員收不到那種通知

async function usableSources(modules: NotificationModule[]): Promise<NotificationModule[]> {
  const [usable, session] = await Promise.all([usableModules(modules), requireSession()]);
  return notificationSourcesFor(usable, session.role);
}

/** 鈴鐺面板 面板打開時才算繪 */
export async function BellAlertSettings({ modules }: { modules: NotificationModule[] }) {
  const usable = await usableSources(modules);
  return (
    <>
      <AlertSwitchTable modules={usable} />
      <AlertSettingsHelp />
      <BrowserPermissionNotice modules={usable} />
    </>
  );
}

/** 通知頁 */
export async function UsableNotificationSettings({ modules }: { modules: NotificationModule[] }) {
  return <NotificationSettings modules={await usableSources(modules)} pushKey={pushKeys()?.publicKey ?? null} />;
}
