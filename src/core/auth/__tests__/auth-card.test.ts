import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { markup, textOf } from "@/dev/test-helpers";

vi.stubEnv("SESSION_SECRET", "p".repeat(32));

const { AuthCard } = await import("../auth-card");
const { config } = await import("@/proxy");

const FOLDER = "public/auth-photos";
// 作者與授權照 Wikimedia Commons 的原始頁面
const COMMONS = {
  dusk: { page: "https://commons.wikimedia.org/wiki/File:Taipei_Skyline_at_dusk_20251223.jpg", author: "Ken Marshall", license: "CC BY 4.0" },
  night: { page: "https://commons.wikimedia.org/wiki/File:Taipei_Night_Skyline_20231031.jpg", author: "Ken Marshall", license: "CC BY 2.0" },
};

const card = () => markup(AuthCard({ title: "登入", children: createElement("p", null, "表單") }));
const imagesIn = (html: string) => [...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
/** proxy 的 matcher 整段比對 比對到的要登入 */
const needsLogin = (pathname: string) => new RegExp(`^${config.matcher[0]}$`).test(pathname);

describe("登入、註冊與重設密碼共用的照片", () => {
  it("淺色的黃昏與深色的夜景，寬螢幕與手機各一張", () => {
    const images = imagesIn(card());

    expect(images.filter((src) => src.includes("dusk"))).toHaveLength(2);
    expect(images.filter((src) => src.includes("night"))).toHaveLength(2);
  });

  it("照片放在不用登入的資料夾：還沒登入的人也讀得到（public/images 要登入）", () => {
    const images = imagesIn(card());

    expect(images.length).toBeGreaterThan(0);
    for (const src of images) {
      expect(needsLogin(src), src).toBe(false);
      expect(existsSync(`public${src}`), src).toBe(true);
    }
  });

  it("畫面上標出攝影者與授權（CC BY 要求署名），黃昏與夜景的授權不同", () => {
    const text = textOf(card());

    for (const photo of Object.values(COMMONS)) expect(text).toContain(`${photo.author}（${photo.license}）`);
  });

  it("手機的照片橫幅放不下署名，表單下面也標出攝影者與授權（站長要的）：照片上與表單下各一行，授權照 Commons 寫", () => {
    const text = textOf(card());

    for (const photo of Object.values(COMMONS)) expect(text.split(`攝影：${photo.author}（${photo.license}）`), photo.license).toHaveLength(3);
  });

  it("照片是裝飾：alt 留空，報讀器不念", () => {
    for (const tag of card().match(/<img[^>]*>/g) ?? []) expect(tag).toContain('alt=""');
  });
});

describe("照片資料夾（public/auth-photos）", () => {
  const files = readdirSync(FOLDER).filter((name) => name !== "LICENSE.md");

  it("資料夾裡的每一張都有用到，用到的都在資料夾裡", () => {
    expect(imagesIn(card()).map((src) => src.replace("/auth-photos/", "")).toSorted()).toEqual(files.toSorted());
  });

  it("都是真的 WebP 點陣圖", () => {
    for (const file of files) {
      const head = readFileSync(`${FOLDER}/${file}`).subarray(0, 12).toString("latin1");
      expect(head.slice(0, 4) + head.slice(8), file).toBe("RIFFWEBP");
    }
  });

  it("LICENSE.md 寫明每一張的作者、授權與原始頁面", () => {
    const license = readFileSync(`${FOLDER}/LICENSE.md`, "utf8");

    for (const file of files) {
      const photo = file.includes("dusk") ? COMMONS.dusk : COMMONS.night;
      const row = license.split("\n").find((line) => line.includes(`\`${file}\``)) ?? "";
      expect(row, file).toContain(photo.author);
      expect(row, file).toContain(photo.license);
      expect(row, file).toContain(photo.page);
    }
  });
});
