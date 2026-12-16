import type { ModuleInfo } from "@/core/module";

/** 電量提醒每兩小時一次 UTC 的雙數小時 */
const EVERY_TWO_HOURS: readonly number[] = Array.from({ length: 12 }, (_, i) => i * 2);

export const zzzInfo: ModuleInfo = {
  id: "zzz",
  name: "絕區零",
  href: "/zzz",
  description: "連結 HoYoLAB 帳號：電量與即時便箋、代理人，每天自動簽到與兌換",
  icon: "/icons/ui/videotape.svg",
  cover: "/images/scenes/module-zzz.svg",
  accent: "violet",
  services: [
    { id: "zzz:note", label: "HoYoLAB 絕區零即時便箋" },
    { id: "zzz:checkin", label: "HoYoLAB 絕區零簽到" },
    { id: "zzz:codes", label: "社群的絕區零兌換碼清單" },
    { id: "zzz:signals", label: "HoYoLAB 絕區零調頻紀錄" },
  ],
  crons: [
    { id: "zzz:battery", label: "電量提醒", hours: EVERY_TWO_HOURS },
    { id: "zzz:checkin", label: "每日簽到", hours: [17] },
    { id: "zzz:reencrypt", label: "重新加密 cookie", hours: [17] },
    { id: "zzz:redeem", label: "自動兌換", hours: [5] },
  ],
};
