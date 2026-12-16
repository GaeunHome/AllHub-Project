// 遊戲的屬性 職業與數值圖示是內建的靜態檔 public/icons/zzz/ 來源與授權見 public/icons/LICENSE.md
// 編號依社群整理的資料 還沒用真實帳號驗證 認不得的畫面退回文字

/** 名稱或圖示是 null 時畫面寫文字或不畫 */
export type GameTag = { name: string | null; icon: string | null };

const NONE: GameTag = { name: null, icon: null };
const tag = (name: string, file: string, kind: "element" | "specialty", ext = "svg"): GameTag => ({ name, icon: `/icons/zzz/${kind}/${file}.${ext}` });

/** element_type 204 與 300 不確定是什麼 不放 */
const ELEMENTS: Record<number, GameTag> = {
  200: tag("物理", "physical", "element"),
  201: tag("火", "fire", "element"),
  202: tag("冰", "ice", "element"),
  203: tag("電", "electric", "element"),
  205: tag("以太", "ether", "element"),
};

/** 子屬性 玄墨與凜刃沒有圖示 只寫名稱 */
const SUB_ELEMENTS: Record<number, GameTag> = {
  1: tag("烈霜", "frost", "element"),
  2: { name: "玄墨", icon: null },
  4: { name: "凜刃", icon: null },
};

export function elementOf(type: number | null, sub: number | null): GameTag {
  if (sub !== null && SUB_ELEMENTS[sub]) return SUB_ELEMENTS[sub];
  return (type !== null && ELEMENTS[type]) || NONE;
}

// 鋒御代理人的 sub_element_type 5 官方百科照主屬性寫 不是另外的屬性
const MAIN_ELEMENT_SUBS = new Set([0, 5]);

/** 有沒有認得這個屬性編號 不認得的記 log */
export const knownElement = (type: number | null, sub: number | null): boolean => (sub !== null && !MAIN_ELEMENT_SUBS.has(sub) ? Boolean(SUB_ELEMENTS[sub]) : type !== null && Boolean(ELEMENTS[type]));

const PROFESSIONS: Record<number, GameTag> = {
  1: tag("強攻", "attack", "specialty", "png"),
  2: tag("擊破", "stun", "specialty", "png"),
  3: tag("異常", "anomaly", "specialty", "png"),
  4: tag("支援", "support", "specialty", "png"),
  5: tag("防護", "defense", "specialty", "png"),
  6: tag("命破", "rupture", "specialty", "png"),
  7: tag("鋒御", "armorer", "specialty", "png"),
};

export function professionOf(id: number | null): GameTag {
  return (id !== null && PROFESSIONS[id]) || NONE;
}

/** 數值名稱照 HoYoLAB 的繁中 百分比與固定值共用一個圖示 */
const STATS: Record<string, string> = {
  生命值: "hp",
  攻擊力: "atk",
  基礎攻擊力: "atk",
  防禦力: "def",
  衝擊力: "impact",
  暴擊率: "crit-rate",
  暴擊傷害: "crit-dmg",
  異常掌控: "anomaly-mastery",
  異常精通: "anomaly-proficiency",
  穿透率: "pen-ratio",
  穿透值: "pen",
  能量自動回復: "energy-regen",
  能量回復: "energy-regen",
  貫穿力: "sheer-force",
};
const DAMAGE_BONUS: [string, string][] = [
  ["物理", "physical"],
  ["火", "fire"],
  ["冰", "ice"],
  ["電", "electric"],
  ["以太", "ether"],
];

/** 屬性傷害加成用屬性的圖示 認不得的不畫 */
export function statIconOf(name: string | null): string | null {
  if (!name) return null;
  const key = name.replace(/[%\s]/g, "");
  if (STATS[key]) return `/icons/zzz/stat/${STATS[key]}.svg`;
  const damage = key.includes("傷害加成") ? DAMAGE_BONUS.find(([label]) => key.startsWith(label)) : undefined;
  return damage ? `/icons/zzz/element/${damage[1]}.svg` : null;
}
