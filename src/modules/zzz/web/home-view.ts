import { batteryAtThreshold } from "../lib/battery";
import type { ZzzAccountView } from "../service/accounts";
import type { NoteFetch } from "../service/page-reads";

type AccountNotice = { tone: "danger" | "warning"; title: string; detail: string };

/** 首頁要提醒的事 一個帳號最多一件 cookie 失效時便箋讀不到 優先說這件 */
export function accountNotice(account: Pick<ZzzAccountView, "nickname" | "batteryAlertThreshold">, result: NoteFetch): AccountNotice | null {
  const name = account.nickname ?? "繩匠";
  if (!result.ok) return result.cookieInvalid ? { tone: "danger", title: "HoYoLAB cookie 已失效", detail: name } : null;
  const { battery, batteryMax } = result.note;
  if (!batteryAtThreshold(result.note, account.batteryAlertThreshold)) return null;
  return { tone: "warning", title: "電量快滿了", detail: `${name} ${battery}/${batteryMax ?? "—"}` };
}
