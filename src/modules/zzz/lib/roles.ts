// 同一個 HoYoLAB 帳號在各伺服器各有角色 連結時讓使用者選 頁面上用伺服器名稱切換

/** 絕區零海外的四個伺服器 代碼跟星穹鐵道不同 */
const SERVERS: Record<string, string> = {
  prod_gf_us: "美服",
  prod_gf_eu: "歐服",
  prod_gf_jp: "亞服",
  prod_gf_sg: "台港澳服",
};

/** 認不得的伺服器用 HoYoLAB 給的 region_name */
export function serverLabel(region: string, regionName?: string | null): string {
  return SERVERS[region] ?? regionName ?? region;
}

type Leveled = { level: number | null };

/** 使用者通常只玩一個伺服器 預設勾等級最高的 同等級挑前面的 */
export function defaultRoleSelection<T extends Leveled & { uid: string }>(roles: T[]): string[] {
  if (roles.length === 0) return [];
  const best = roles.reduce((top, r) => ((r.level ?? -1) > (top.level ?? -1) ? r : top), roles[0]);
  return [best.uid];
}
