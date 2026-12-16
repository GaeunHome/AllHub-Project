// HoYoWiki 的代理人頁 戰績只有到腰的胸像 百科的畫廊才有透明底的全身官方立繪
// 照社群工具整理 尚未用真實帳號驗證 讀不到時畫面退回戰績的胸像

import { asArray, asRecord, createMissing, text } from "@/core/json";
import { image } from "./image";

/** 原圖有好幾 MB 請 CDN 縮成 900 寬的 webp 透明底照留 */
const RESIZE = "x-oss-process=image/resize,w_900/format,webp";

export function resizedWikiImage(url: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}${RESIZE}`;
}

export type WikiPortrait = { portrait: string | null; missing: string[] };

type GalleryItem = { key: string; img: string };

/** 畫廊的 data 是 JSON 字串 解不開或沒有清單當成沒有 */
function galleryOf(data: unknown): GalleryItem[] | null {
  if (typeof data !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  const list = asRecord(parsed)?.list;
  if (!Array.isArray(list)) return null;
  return list.flatMap((item): GalleryItem[] => {
    const key = text(asRecord(item)?.key);
    const img = image(asRecord(item)?.img);
    return key !== null && img !== null ? [{ key, img }] : [];
  });
}

/**
 * 原版的標題每個人不一樣 有官方立繪也有角色立繪 都沒有空白 造型的是名字加造型 空一格再接立繪
 * 換了造型找同名的 百科還沒有就用原版的
 */
export function parseWikiPortrait(data: unknown, skinName: string | null): WikiPortrait {
  const missing = createMissing();
  const modules = missing.list(asRecord(asRecord(data)?.page), "modules", "page.modules");
  const gallery = modules
    .flatMap((module) => asArray(asRecord(module)?.components))
    .map(asRecord)
    .find((component) => component?.component_id === "gallery_character");
  if (!gallery) {
    if (modules.length > 0) missing.add("page.modules[].gallery_character");
    return { portrait: null, missing: missing.sorted() };
  }
  const items = galleryOf(gallery.data);
  if (items === null) {
    missing.add("gallery_character.list");
    return { portrait: null, missing: missing.sorted() };
  }
  const portraits = items.filter((item) => item.key.includes("立繪"));
  const skin = skinName === null ? undefined : portraits.find((item) => /\s/.test(item.key) && item.key.includes(skinName));
  const original = portraits.find((item) => !/\s/.test(item.key));
  const chosen = skin ?? original;
  return { portrait: chosen ? resizedWikiImage(chosen.img) : null, missing: missing.sorted() };
}
