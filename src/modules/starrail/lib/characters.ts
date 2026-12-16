// 沒有公開文件 欄位依 genshin.py 整理 還沒用真實帳號驗證
// 讀不到的給 null 並記下路徑 接真實帳號時看 log 就知道

import { asRecord, boolOf, createMissing, numberOf, text } from "@/core/json";
import { ELEMENTS, elementIconUrl, elementOf, pathIconUrl, pathOf, propertyIconUrl } from "./game-icons";
import { image } from "./image";
import { DATA_NOT_PUBLIC } from "./retcodes";
import type { RelicGrade, RelicRating } from "./relic-score";
import { interpretWith, type HoyolabResult } from "./responses";

/**
 * times 是原樣的次數 畫面用 relicUpgrades 換成強化次數
 * icon 對照表以外的屬性是 null useful 是評分時標的角色用得到的副詞條
 */
export type RelicStat = { type: number | null; name: string; value: string | null; times: number | null; icon: string | null; useful?: boolean };

export type Relic = {
  id: number | null;
  /** 1 到 4 是頭手軀幹腳的遺器 5 和 6 是位面飾品 */
  pos: number | null;
  name: string | null;
  level: number | null;
  rarity: number | null;
  icon: string | null;
  mainStat: RelicStat | null;
  subStats: RelicStat[];
  /** 評分見 relic-score.ts 不是五星是 null 角色不在權重表時沒有這一欄 */
  rating?: RelicRating | null;
};

export type LightCone = { id: number | null; name: string | null; level: number | null; superimposition: number | null; rarity: number | null; icon: string | null };

export type Eidolon = { pos: number | null; name: string | null; icon: string | null; unlocked: boolean | null };

export type StatLine = { type: number | null; name: string; icon: string | null; base: string | null; add: string | null; final: string | null };

/** skill 是普攻戰技這類技能 major 是額外能力 bonus 是屬性加成 */
export type Trace = { kind: "skill" | "major" | "bonus"; name: string | null; typeLabel: string | null; level: number | null; icon: string | null; activated: boolean | null };

export type StarrailCharacter = {
  id: number;
  name: string | null;
  level: number | null;
  /** 星魂 也就是 rank */
  eidolon: number | null;
  rarity: number | null;
  /** 小寫的英文代號 例如 quantum */
  element: string | null;
  /** 內建屬性圖示的站內路徑 見 lib/game-icons.ts */
  elementIcon: string | null;
  /** 命途 base_type 1 到 9 */
  path: number | null;
  pathIcon: string | null;
  icon: string | null;
  image: string | null;
  lightCone: LightCone | null;
  relics: Relic[];
  eidolons: Eidolon[];
  stats: StatLine[];
  traces: Trace[];
  /** 遺器總評 角色不在權重表或沒有五星遺器時沒有這一欄 */
  relicGrade?: RelicGrade;
};

export type CharacterList = { characters: StarrailCharacter[]; missing: string[] };

const NOT_PUBLIC_HINT = "角色詳情沒有公開：到 HoYoLAB → 戰績 → 設定，打開角色詳情後再重新整理";

export function interpretCharacters(json: unknown): HoyolabResult<CharacterList> {
  const result = interpretWith(json, parseCharacters);
  if (!result.ok && result.retcode === DATA_NOT_PUBLIC) return { ...result, message: `${NOT_PUBLIC_HINT}（${result.retcode}）` };
  return result;
}

// 4 是歡愉命途的歡愉技 跟技能一樣有等級
const TRACE_KINDS: Record<number, Trace["kind"]> = { 1: "bonus", 2: "skill", 3: "major", 4: "skill" };

export function parseCharacters(data: unknown): CharacterList {
  const missing = createMissing();
  const need = missing.need;
  const listAt = missing.list;

  const root = asRecord(data);
  const propertyInfo = asRecord(root?.property_info);
  if (root && !propertyInfo) missing.add("property_info");
  const propertyName = (type: number | null, preferRelic: boolean): string => {
    if (type === null) return "屬性";
    const info = asRecord(propertyInfo?.[String(type)]);
    const name = (preferRelic ? text(info?.property_name_relic) : null) ?? text(info?.name);
    if (name) return name;
    missing.add(`property_info.${type}`);
    return `屬性 ${type}`;
  };
  // 跟屬性命途一樣用內建圖示 固定的小圖示不向外部載入
  // 對照表以外的新屬性不顯示圖示 只是裝飾所以不記 missing
  const propertyIcon = propertyIconUrl;

  const relicStat = (value: unknown, path: string): RelicStat | null => {
    const stat = asRecord(value);
    if (!stat) return null;
    const type = need(numberOf(stat.property_type), `${path}.property_type`);
    return { type, name: propertyName(type, true), value: need(text(stat.value), `${path}.value`), times: need(numberOf(stat.times), `${path}.times`), icon: propertyIcon(type) };
  };

  const relic = (value: unknown, path: string): Relic | null => {
    const r = asRecord(value);
    if (!r) return null;
    return {
      id: numberOf(r.id),
      pos: need(numberOf(r.pos), `${path}.pos`),
      name: need(text(r.name), `${path}.name`),
      level: need(numberOf(r.level), `${path}.level`),
      rarity: need(numberOf(r.rarity), `${path}.rarity`),
      icon: need(image(r.icon), `${path}.icon`),
      // 沒裝主屬性時是 null genshin.py 也略過
      mainStat: r.main_property === null ? null : relicStat(r.main_property, `${path}.main_property`),
      subStats: listAt(r, "properties", `${path}.properties`).flatMap((s) => relicStat(s, `${path}.properties[]`) ?? []),
    };
  };

  const lightCone = (value: unknown, path: string): LightCone | null => {
    // 沒裝光錐時 equip 是 null 這是正常情況
    if (value === null) return null;
    const equip = asRecord(value);
    if (!equip) return need(null, path);
    return {
      id: numberOf(equip.id),
      name: need(text(equip.name), `${path}.name`),
      level: need(numberOf(equip.level), `${path}.level`),
      superimposition: need(numberOf(equip.rank), `${path}.rank`),
      rarity: need(numberOf(equip.rarity), `${path}.rarity`),
      icon: need(image(equip.icon), `${path}.icon`),
    };
  };

  const character = (value: unknown): StarrailCharacter[] => {
    const c = asRecord(value);
    const id = numberOf(c?.id);
    if (!c || id === null) {
      missing.add("avatar_list[].id");
      return [];
    }
    const at = (key: string) => `avatar_list[].${key}`;
    const element = need(text(c.element)?.toLowerCase() ?? null, at("element"));
    const path = need(numberOf(c.base_type), at("base_type"));
    const relics = [...listAt(c, "relics", at("relics")), ...listAt(c, "ornaments", at("ornaments"))]
      .flatMap((r) => relic(r, at("relics[]")) ?? [])
      .sort((a, b) => (a.pos ?? 99) - (b.pos ?? 99));
    return [
      {
        id,
        name: need(text(c.name), at("name")),
        level: need(numberOf(c.level), at("level")),
        eidolon: need(numberOf(c.rank), at("rank")),
        rarity: need(numberOf(c.rarity), at("rarity")),
        element,
        elementIcon: elementIconUrl(element),
        path,
        pathIcon: pathIconUrl(path),
        icon: need(image(c.icon), at("icon")),
        image: need(image(c.image), at("image")),
        lightCone: lightCone(c.equip, at("equip")),
        relics,
        eidolons: listAt(c, "ranks", at("ranks")).flatMap((value) => {
          const rank = asRecord(value);
          if (!rank) return [];
          return [
            {
              pos: need(numberOf(rank.pos), at("ranks[].pos")),
              name: need(text(rank.name), at("ranks[].name")),
              icon: need(image(rank.icon), at("ranks[].icon")),
              unlocked: need(boolOf(rank.is_unlocked), at("ranks[].is_unlocked")),
            },
          ];
        }),
        stats: listAt(c, "properties", at("properties")).flatMap((value) => {
          const stat = asRecord(value);
          if (!stat) return [];
          const type = need(numberOf(stat.property_type), at("properties[].property_type"));
          return [
            {
              type,
              name: propertyName(type, false),
              icon: propertyIcon(type),
              base: need(text(stat.base), at("properties[].base")),
              add: need(text(stat.add), at("properties[].add")),
              final: need(text(stat.final), at("properties[].final")),
            },
          ];
        }),
        traces: listAt(c, "skills", at("skills")).flatMap((value) => {
          const skill = asRecord(value);
          const pointType = numberOf(skill?.point_type);
          const kind = TRACE_KINDS[pointType ?? -1];
          if (!skill || !kind) {
            // 真實回應有沒看過的代碼 記下數字才知道是什麼
            missing.add(at(pointType === null ? "skills[].point_type" : `skills[].point_type=${pointType}`));
            return [];
          }
          const stage = asRecord((Array.isArray(skill.skill_stages) ? skill.skill_stages : [])[0]);
          const remake = text(skill.remake) ?? text(stage?.remake);
          return [
            {
              kind,
              name: need(text(stage?.name), at("skills[].skill_stages[].name")),
              // remake 是普攻 戰技這類短標籤 太長的不是標籤就不顯示
              typeLabel: remake && remake.length <= 8 ? remake : null,
              level: need(numberOf(skill.level), at("skills[].level")),
              icon: need(image(skill.item_url), at("skills[].item_url")),
              activated: need(boolOf(skill.is_activated), at("skills[].is_activated")),
            },
          ];
        }),
      },
    ];
  };

  const list = root?.avatar_list;
  if (!Array.isArray(list)) return { characters: [], missing: ["avatar_list"] };
  const characters = list.flatMap(character);
  return { characters, missing: missing.sorted() };
}

/** 篩選選單的順序 */
export const ELEMENT_ORDER = Object.keys(ELEMENTS);
const RELIC_SLOTS = ["頭部", "手部", "軀幹", "腳部", "位面球", "連結繩"];

/** 認不得的屬性原樣顯示 HoYoLAB 新增屬性時至少看得到 */
export function elementLabel(element: string | null): string | null {
  return element === null ? null : (elementOf(element)?.label ?? element);
}

export function pathLabel(path: number | null): string | null {
  return pathOf(path)?.label ?? null;
}

/**
 * 強化次數是 times 減 1 推定 times 跟 Enka 的 cnt 一樣含初始那一次
 * 依據是使用者回報的畫面 還沒用真實帳號的回應確認
 */
export function relicUpgrades(times: number | null): number {
  return times !== null && Number.isInteger(times) && times >= 2 ? times - 1 : 0;
}

export function relicSlotLabel(pos: number | null): string | null {
  if (pos === null) return null;
  return RELIC_SLOTS[pos - 1] ?? `位置 ${pos}`;
}
