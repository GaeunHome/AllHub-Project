import type { ModuleInfo } from "@/core/module";

export const travelInfo: ModuleInfo = {
  id: "travel",
  name: "旅遊",
  href: "/travel",
  description: "跟同行的人一起排行程，拖曳換順序時間自動重算",
  icon: "/icons/ui/plane.svg",
  cover: "/images/scenes/module-travel.svg",
  accent: "blue",
  crons: [{ id: "travel:cleanup", label: "清理結束的旅程", hours: [19] }],
};
