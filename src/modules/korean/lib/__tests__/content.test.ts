import { describe, expect, it } from "vitest";
import { checkVocab, readIndex, readLock, readVocabFiles, simplifiedIn } from "@/dev/korean-content";
import { VOCAB_LOADERS } from "../content/vocab/loaders";
import type { VocabEntry, VocabIndex } from "../vocab";

// 規劃的〈內容的產生與審查〉 詞庫只能用 src/dev/korean-content.ts 產生 這裡用同一套檢查

const index = readIndex();
const files = readVocabFiles(index);
const lock = readLock();
const entries = Object.values(files).flat();

describe("詞庫的內容", () => {
  it("格式、id、簡體字、「·」與例句來源都通過檢查", () => {
    expect(entries.length).toBeGreaterThan(900);
    expect(checkVocab(index, files, lock)).toEqual([]);
  });

  it("ids.lock 只增不減、不重複：發過的 id 都還在詞庫裡，拿掉的要標 retired", () => {
    const active = new Set(entries.map((entry) => entry.id));
    const retired = new Set(index.retired);

    expect(new Set(lock).size).toBe(lock.length);
    expect(lock.filter((id) => !active.has(id) && !retired.has(id))).toEqual([]);
    expect([...active].filter((id) => !lock.includes(id))).toEqual([]);
  });

  it("每個例句都有來源，Tatoeba 的留著句子編號", () => {
    const examples = entries.flatMap((entry) => (entry.ex ? [entry.ex] : []));

    expect(examples.length).toBeGreaterThan(500);
    expect(examples.filter((ex) => !/^(?:krdict|tatoeba:\d+)$/.test(ex.src))).toEqual([]);
  });

  it("瀏覽器載入得到每一個詞庫檔：loaders.ts 跟 index.json 列的檔一樣", () => {
    expect(Object.keys(VOCAB_LOADERS).sort()).toEqual(Object.keys(index.files).sort());
  });
});

describe("詞庫的檢查擋得住", () => {
  const entry: VocabEntry = { id: "w:17287", ko: "가게", pos: "名詞", zh: "商店、店鋪", pron: "가게", level: "A", ex: { ko: "가게 문을 열었어요.", zh: "店開門了。", src: "krdict" } };
  const one = (overrides: Partial<VocabEntry>) => checkVocab({ files: { "a-001": ["w:17287"] }, retired: [] }, { "a-001": [{ ...entry, ...overrides }] }, ["w:17287"]);

  it("中文欄的簡體字（照 macOS ICU 的繁簡轉換）", () => {
    expect(simplifiedIn("商店、店铺")).toEqual(["铺"]);
    expect(simplifiedIn("台灣的捷運很乾淨")).toEqual([]);
    expect(one({ zh: "商店、店铺" })).toHaveLength(1);
    expect(one({ ex: { ...entry.ex!, zh: "我们去商店。" } })).toHaveLength(1);
  });

  it("「·」與沒有來源的例句", () => {
    expect(one({ zh: "商店·店鋪" })).toHaveLength(1);
    expect(one({ ex: { ...entry.ex!, src: "" } })).toHaveLength(1);
  });

  it("韓文欄有別的文字", () => {
    expect(one({ ko: "가게(店)" })).toHaveLength(1);
  });

  it("發過的 id 不見了又沒標 retired；標了 retired 的就可以", () => {
    const empty: VocabIndex = { files: { "a-001": [] }, retired: [] };

    expect(checkVocab(empty, { "a-001": [] }, ["w:17287"])).toEqual(["w:17287：在 ids.lock 裡卻不見了 拿掉的詞要標 retired"]);
    expect(checkVocab({ ...empty, retired: ["w:17287"] }, { "a-001": [] }, ["w:17287"])).toEqual([]);
  });

  it("新的 id 沒寫進 ids.lock、或 ids.lock 有重複", () => {
    expect(checkVocab({ files: { "a-001": ["w:17287"] }, retired: [] }, { "a-001": [entry] }, [])).toHaveLength(1);
    expect(checkVocab({ files: { "a-001": ["w:17287"] }, retired: [] }, { "a-001": [entry] }, ["w:17287", "w:17287"])).toHaveLength(1);
  });
});
