import content from "./content/shadowing.json";
import { SHADOW_SET_ID_PATTERN, shadowItemId, type ShadowContent, type ShadowSet } from "./shadowing-rules";

// 跟讀的句子只在伺服器讀 頁面把要練的那一組交給畫面 client 元件不能 import 這個檔

/** 照文法課的順序由淺到深 */
export const SHADOW_SETS: readonly ShadowSet[] = (content as ShadowContent).sets;

const BY_ID = new Map(SHADOW_SETS.map((set) => [set.id, set]));
const ITEMS = new Set(SHADOW_SETS.map((set) => shadowItemId(set.id)));

export const findShadowSet = (id: string | undefined): ShadowSet | undefined => (id && SHADOW_SET_ID_PATTERN.test(id) ? BY_ID.get(id) : undefined);

/** 進度只收現在有的組 拿掉的組不再收 */
export const isKnownShadowItem = (item: string): boolean => ITEMS.has(item);
