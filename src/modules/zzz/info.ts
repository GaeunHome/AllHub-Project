import type { ModuleInfo } from "@/core/module";

export const zzzInfo: ModuleInfo = {
  id: "zzz",
  name: "絕區零",
  href: "/zzz",
  description: "連結絕區零的 HoYoLAB 帳號，看遊戲頭像與戰績",
  icon: "/icons/ui/videotape.svg",
  accent: "violet",
  crons: [{ id: "zzz:reencrypt", label: "重新加密 cookie", hours: [17] }],
};
