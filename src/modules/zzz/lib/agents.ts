// 代理人的清單與詳情 欄位依 genshin.py 的 ZZZPartialAgent 與 ZZZFullAgent 還沒用真實帳號驗證
// 讀不到的欄位給 null 認不得的屬性與職業只記編號

import { asArray, asRecord, createMissing, numberOf, text } from "@/core/json";
import { elementOf, knownElement, professionOf, type GameTag } from "./game-icons";
import { image } from "./image";

export type Rarity = "S" | "A" | "B";

export type AgentSummary = {
  id: number;
  name: string | null;
  level: number | null;
  /** 意象 0 到 6 */
  rank: number | null;
  rarity: Rarity | null;
  element: GameTag;
  profession: GameTag;
  /** 方形頭像 role_square_url */
  image: string | null;
};

const rarityOf = (value: unknown): Rarity | null => {
  const rarity = text(value);
  return rarity === "S" || rarity === "A" || rarity === "B" ? rarity : null;
};

function summaryOf(record: Record<string, unknown>, id: number, unknown: Set<string>): AgentSummary {
  const elementType = numberOf(record.element_type);
  const subElement = numberOf(record.sub_element_type);
  const profession = numberOf(record.avatar_profession);
  if (!knownElement(elementType, subElement)) unknown.add(subElement ? `sub_element_type ${subElement}` : `element_type ${elementType}`);
  if (profession !== null && professionOf(profession).name === null) unknown.add(`avatar_profession ${profession}`);
  return {
    id,
    name: text(record.name_mi18n) ?? text(record.full_name_mi18n),
    level: numberOf(record.level),
    rank: numberOf(record.rank),
    rarity: rarityOf(record.rarity),
    element: elementOf(elementType, subElement),
    profession: professionOf(profession),
    image: image(record.role_square_url),
  };
}

/** unknown 是認不得的編號 只給 log 用 */
export type AgentList = { agents: AgentSummary[]; unknown: string[]; missing: string[] };

export function parseAgents(data: unknown): AgentList {
  const missing = createMissing();
  const unknown = new Set<string>();
  const agents = missing.list(asRecord(data), "avatar_list", "avatar_list").flatMap((item) => {
    const record = asRecord(item);
    const id = numberOf(record?.id);
    return record && id !== null ? [summaryOf(record, id, unknown)] : [];
  });
  return { agents, unknown: [...unknown].sort(), missing: missing.sorted() };
}

const RARITY_ORDER: Record<string, number> = { S: 0, A: 1, B: 2 };

/** 使用者要的 等級高的在前 同等級 S 在 A 前 */
export function sortAgents(agents: AgentSummary[]): AgentSummary[] {
  return [...agents].sort((a, b) => (b.level ?? -1) - (a.level ?? -1) || (RARITY_ORDER[a.rarity ?? ""] ?? 9) - (RARITY_ORDER[b.rarity ?? ""] ?? 9) || a.id - b.id);
}

export type AgentFilter = { rarity?: Rarity; element?: string; profession?: string };

export function filterAgents(agents: AgentSummary[], filter: AgentFilter): AgentSummary[] {
  return agents.filter(
    (agent) =>
      (!filter.rarity || agent.rarity === filter.rarity) && (!filter.element || agent.element.name === filter.element) && (!filter.profession || agent.profession.name === filter.profession),
  );
}

export type Stat = { name: string; value: string };
export type DiscSub = Stat & { upgrades: number; valid: boolean };
/** hits 是有效詞條命中幾次 有效的副屬性的 level 加總 */
export type Disc = { slot: number; name: string | null; setName: string | null; icon: string | null; level: number | null; rarity: Rarity | null; main: Stat | null; subs: DiscSub[]; hits: number };
export type DiscSet = { name: string; count: number; two: string | null; four: string | null };
export type Weapon = { name: string | null; icon: string | null; level: number | null; refine: number | null; rarity: Rarity | null; main: Stat | null; sub: Stat | null; effectTitle: string | null; effect: string | null };
export type Skill = { type: number; label: string; level: number | null };

/** 等級照 HoYoLAB 的 ER_S_Plus 這類代碼拆開 plus 寫成 S+ crown 是最高的 SSS+ 加皇冠 */
export type DiscGrade = { rank: "SSS" | "SS" | "S" | "A" | "B" | "C"; plus: boolean; crown: boolean };
/** HoYoLAB 自己算的評分 認不得的等級格式 grade 是 null */
export type DiscRating = { grade: DiscGrade | null; score: number | null; hits: number | null; effective: string[] };

export type AgentDetail = AgentSummary & {
  /** 戰績的立繪 684x356 的胸像 讀不到百科的全身立繪時用它 */
  portrait: string | null;
  /** 立繪的底色 只收色碼 */
  paintingColor: string | null;
  stats: Stat[];
  skills: Skill[];
  weapon: Weapon | null;
  discs: Disc[];
  sets: DiscSet[];
  /** 驅動光碟的評分 HoYoLAB 有算時才有 */
  rating: DiscRating | null;
  /** HoYoWiki 代理人頁的 entry id 全身立繪從那裡讀 */
  wikiEntry: number | null;
  /** 換了造型時的造型名稱 穿原版是 null */
  skinName: string | null;
};

/** 代理人頁的網址最後是 entry id 例如 wiki.hoyolab.com/pc/zzz/entry/537 */
function wikiEntryOf(url: string | null): number | null {
  const id = url ? /\/entry\/(\d+)\/?(?:[?#]|$)/.exec(url)?.[1] : undefined;
  const entry = id ? Number(id) : null;
  return entry !== null && Number.isSafeInteger(entry) && entry > 0 ? entry : null;
}

/** 目前的立繪跟哪一個造型的一樣 原版的不算 */
function skinNameOf(record: Record<string, unknown>): string | null {
  const current = text(record.role_vertical_painting_url);
  const skin = asArray(record.skin_list)
    .map(asRecord)
    .find((item) => current !== null && text(item?.skin_vertical_painting_url) === current);
  return skin && skin.is_original !== true ? text(skin.skin_name) : null;
}

/** genshin.py 的 ZZZSkillType 畫面照遊戲裡的順序 */
const SKILLS: [number, string][] = [
  [0, "普通攻擊"],
  [2, "閃避"],
  [6, "支援技"],
  [1, "特殊技"],
  [3, "連攜技"],
  [5, "核心技"],
];

const STYLE_TAG = /^\/?[a-z]+(?:=[^<>]*)?$/i;

/**
 * 說明文字的顏色標籤 <color=#2BAD00> 只是遊戲裡的樣式 逐字掃過拿掉
 * 用 regex 替換時疊在一起的標籤會漏 CodeQL 也會當成沒清乾淨
 */
export function withoutStyleTags(content: string): string {
  let result = "";
  let index = 0;
  for (let open = content.indexOf("<"); open >= 0; open = content.indexOf("<", index)) {
    const close = content.indexOf(">", open);
    if (close < 0) break;
    const inner = content.indexOf("<", open + 1);
    // 中間又有 < 時前一個不是標籤的開頭 從裡面那個重新看
    if (inner >= 0 && inner < close) {
      result += content.slice(index, inner);
      index = inner;
      continue;
    }
    result += content.slice(index, open);
    if (!STYLE_TAG.test(content.slice(open + 1, close))) result += content.slice(open, close + 1);
    index = close + 1;
  }
  return result + content.slice(index);
}

const plain = (value: unknown): string | null => {
  const content = text(value);
  return content === null ? null : withoutStyleTags(content).trim() || null;
};

function statOf(value: unknown, field: "final" | "base"): Stat | null {
  const record = asRecord(value);
  const name = text(record?.property_name);
  const amount = text(record?.[field]) ?? text(record?.base);
  return name && amount ? { name, value: amount } : null;
}

function weaponOf(value: unknown): Weapon | null {
  const weapon = asRecord(value);
  if (!weapon) return null;
  return {
    name: text(weapon.name),
    icon: image(weapon.icon),
    level: numberOf(weapon.level),
    refine: numberOf(weapon.star),
    rarity: rarityOf(weapon.rarity),
    main: statOf(asArray(weapon.main_properties)[0], "base"),
    sub: statOf(asArray(weapon.properties)[0], "base"),
    effectTitle: text(weapon.talent_title),
    effect: plain(weapon.talent_content),
  };
}

/** 副屬性的 level 含初始那一次 add 是強化次數 舊的回應沒有 add 時用 level 減 1 */
function discOf(value: unknown): Disc | null {
  const disc = asRecord(value);
  const slot = numberOf(disc?.equipment_type);
  if (!disc || slot === null) return null;
  let hits = 0;
  const subs = asArray(disc.properties).flatMap((item) => {
    const stat = statOf(item, "base");
    const record = asRecord(item);
    if (!stat) return [];
    const level = numberOf(record?.level) ?? 1;
    const upgrades = numberOf(record?.add) ?? Math.max(0, level - 1);
    const valid = record?.valid === true;
    if (valid) hits += 1 + upgrades;
    return [{ ...stat, upgrades, valid }];
  });
  return {
    slot,
    name: text(disc.name),
    setName: text(asRecord(disc.equip_suit)?.name),
    icon: image(disc.icon),
    level: numberOf(disc.level),
    rarity: rarityOf(disc.rarity),
    main: statOf(asArray(disc.main_properties)[0], "base"),
    subs,
    hits,
  };
}

/** 同一套裝只列一次 件數照 equip_suit 的 own */
function setsOf(discs: unknown[]): DiscSet[] {
  const sets = new Map<string, DiscSet>();
  for (const item of discs) {
    const suit = asRecord(asRecord(item)?.equip_suit);
    const name = text(suit?.name);
    if (!name || sets.has(name)) continue;
    sets.set(name, { name, count: numberOf(suit?.own) ?? 0, two: plain(suit?.desc1), four: plain(suit?.desc2) });
  }
  return [...sets.values()];
}

const COLOR = /^#[0-9a-f]{6}$/i;
/** 真實回應看過的有 ER_C 到 ER_SSS_Plus_Crown 沒評分是 ER_Default */
const RATING_CODE = /^ER_(SSS|SS|S|A|B|C)(_Plus)?(_Crown)?$/;
const NOT_RATED = "ER_Default";

function gradeOf(code: string | null, unknown: Set<string>): DiscGrade | null {
  if (code === null) return null;
  const match = RATING_CODE.exec(code);
  if (!match) {
    unknown.add(`equip_rating ${code}`);
    return null;
  }
  return { rank: match[1] as DiscGrade["rank"], plus: match[2] !== undefined, crown: match[3] !== undefined };
}

/** ER_Default 與 0 分是 HoYoLAB 還沒評分 命中次數照樣有 但整塊不畫 */
function ratingOf(value: unknown, unknown: Set<string>): DiscRating | null {
  const plan = asRecord(value);
  const code = text(plan?.equip_rating);
  const score = numberOf(plan?.equip_rating_score);
  if (code === NOT_RATED || score === null || score <= 0) return null;
  return {
    grade: gradeOf(code, unknown),
    score,
    hits: numberOf(plan?.valid_property_cnt),
    // 攻擊力百分比的 name 只寫攻擊力 跟固定值分不出來
    effective: asArray(plan?.plan_effective_property_list).flatMap((item) => text(asRecord(item)?.full_name) ?? text(asRecord(item)?.name) ?? []),
  };
}

/** 一次只問一個代理人 清單裡沒有那個 id 就是沒擁有 回 null */
export function parseAgentDetail(data: unknown, agentId: number): { agent: AgentDetail | null; unknown: string[]; missing: string[] } {
  const missing = createMissing();
  const unknown = new Set<string>();
  const record = missing
    .list(asRecord(data), "avatar_list", "avatar_list")
    .map(asRecord)
    .find((item) => numberOf(item?.id) === agentId);
  if (!record) return { agent: null, unknown: [], missing: missing.sorted() };

  const equip = asArray(record.equip);
  const skillLevels = new Map(asArray(record.skills).map((item) => [numberOf(asRecord(item)?.skill_type), numberOf(asRecord(item)?.level)]));
  const color = text(record.vertical_painting_color);
  const agent: AgentDetail = {
    ...summaryOf(record, agentId, unknown),
    portrait: missing.need(image(record.role_vertical_painting_url), "role_vertical_painting_url"),
    paintingColor: color && COLOR.test(color) ? color : null,
    stats: missing.list(record, "properties", "properties").flatMap((item) => statOf(item, "final") ?? []),
    skills: SKILLS.map(([type, label]) => ({ type, label, level: skillLevels.get(type) ?? null })),
    weapon: weaponOf(record.weapon),
    discs: equip.flatMap((item) => discOf(item) ?? []).sort((a, b) => a.slot - b.slot),
    sets: setsOf(equip),
    rating: ratingOf(record.equip_plan_info, unknown),
    // 新角色可能還沒有百科頁 只有整個 avatar_wiki 不見才算少了欄位
    wikiEntry: wikiEntryOf(text(asRecord(missing.need(asRecord(asRecord(data)?.avatar_wiki), "avatar_wiki"))?.[String(agentId)])),
    skinName: skinNameOf(record),
  };
  return { agent, unknown: [...unknown].sort(), missing: missing.sorted() };
}
