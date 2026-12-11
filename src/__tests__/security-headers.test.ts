import type { NextConfig } from "next";
import { buildCustomRoute } from "next/dist/lib/build-custom-route";
import { hasLocalMatch } from "next/dist/shared/lib/match-local-pattern";
import { describe, expect, it } from "vitest";

// 設定檔在 src 外面 用網址載入
const { default: nextConfig } = (await import(new URL("../../next.config.ts", import.meta.url).href)) as { default: NextConfig };

/** 照建置時寫進 routes-manifest 的比對方式算出一個路徑拿到的標頭 後面的規則蓋掉前面的同名標頭 */
async function headersFor(path: string): Promise<Map<string, string>> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const result = new Map<string, string>();
  for (const rule of rules) {
    if (!new RegExp(buildCustomRoute("header", rule).regex).test(path)) continue;
    for (const header of rule.headers) result.set(header.key.toLowerCase(), header.value);
  }
  return result;
}

const directivesOf = (csp: string | undefined) =>
  new Map(
    (csp ?? "")
      .split(";")
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...values]) => [name.toLowerCase(), values.join(" ")]),
  );

// 頁面 公開頁 webhook 排程 加到主畫面用的檔 每一種都要有
const EVERY_KIND = ["/", "/login", "/register", "/terms", "/account", "/admin", "/youtube/watch/dQw4w9WgXcQ", "/starrail", "/api/twitch/eventsub", "/api/youtube/websub", "/api/cron/twitch:sync", "/api/notifications", "/sw.js", "/manifest.webmanifest", "/icons/app/192.png"];

const AVATAR = "/api/avatars/6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f";
const CAPTCHA = "/api/auth/captcha";

describe("全站安全標頭", () => {
  it("每一種路徑都禁止被別的網站用 iframe 嵌入、不讓瀏覽器猜內容類型", async () => {
    for (const path of [...EVERY_KIND, AVATAR, CAPTCHA]) {
      const headers = await headersFor(path);
      expect(headers.get("x-frame-options"), path).toBe("DENY");
      expect(headers.get("x-content-type-options"), path).toBe("nosniff");
    }
  });

  it("CSP 只放不會壞東西的四個指令：不能被嵌入、不能載入 object、base 與表單送出只能是自己", async () => {
    for (const path of EVERY_KIND) {
      const csp = directivesOf((await headersFor(path)).get("content-security-policy"));
      expect(csp.get("frame-ancestors"), path).toBe("'none'");
      expect(csp.get("object-src"), path).toBe("'none'");
      expect(csp.get("base-uri"), path).toBe("'self'");
      expect(csp.get("form-action"), path).toBe("'self'");
    }
  });

  it("CSP 不限制腳本、樣式與連線：nonce 會讓 Cache Components 的靜態外框失效，YouTube 與 Geetest 也要載入外部腳本", async () => {
    const csp = directivesOf((await headersFor("/")).get("content-security-policy"));

    for (const name of ["default-src", "script-src", "script-src-elem", "style-src", "connect-src", "frame-src", "img-src", "worker-src"]) expect(csp.has(name), name).toBe(false);
  });

  it("頭像與驗證碼圖片保留 route 自己更嚴的 CSP：設定檔的同名標頭會蓋掉 route 的", async () => {
    expect((await headersFor(AVATAR)).has("content-security-policy")).toBe(false);
    expect((await headersFor(CAPTCHA)).has("content-security-policy")).toBe(false);
    // 只排除這兩個 名字開頭一樣的其他路徑照樣要有
    expect((await headersFor("/api/avatarsx")).has("content-security-policy")).toBe(true);
    expect((await headersFor("/api/auth/captchax")).has("content-security-policy")).toBe(true);
  });

  it("Referrer-Policy 跨站時只送網域：YouTube 嵌入的播放器沒有 referrer 會拒絕播放", async () => {
    expect((await headersFor("/youtube/watch/dQw4w9WgXcQ")).get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  // 站長同意的需求改變 跟讀要錄音 站內換頁不會重讀標頭 所以全站都開給自己的網域
  it("Permissions-Policy 關掉相機、定位，麥克風只開給自己的網域（韓文學習的跟讀），不動 YouTube 播放器要用的全螢幕、自動播放與子母畫面", async () => {
    for (const path of ["/youtube/watch/dQw4w9WgXcQ", "/", "/korean/shadowing"]) {
      const policy = new Map(
        ((await headersFor(path)).get("permissions-policy") ?? "")
          .split(",")
          .map((part) => part.trim().split("="))
          .map(([name, value]) => [name, value]),
      );

      for (const name of ["camera", "geolocation"]) expect(policy.get(name), `${path} ${name}`).toBe("()");
      expect(policy.get("microphone"), path).toBe("(self)");
      for (const name of ["fullscreen", "autoplay", "encrypted-media", "picture-in-picture", "clipboard-write", "on-device-speech-recognition"]) expect(policy.has(name), `${path} ${name}`).toBe(false);
    }
  });

  it("圖示的一週快取照舊", async () => {
    expect((await headersFor("/icons/app/192.png")).get("cache-control")).toMatch(/^public, max-age=604800/);
    expect((await headersFor("/login")).has("cache-control")).toBe(false);
  });

  it("登入頁的照片跟圖示一樣快取一週：不用登入的公開檔，再打開登入頁時不用重新下載", async () => {
    expect((await headersFor("/auth-photos/taipei-dusk-wide.webp")).get("cache-control")).toMatch(/^public, max-age=604800/);
    // 要登入的圖由 proxy 驗過才加 設定檔不能給
    expect((await headersFor("/images/scenes/weather-clear-day.svg")).has("cache-control")).toBe(false);
  });
});

describe("圖片最佳化", () => {
  // 設定檔沒關的話 /_next/image 不用登入 誰都能叫 Vercel 轉換公開的圖 用掉額度
  it("整個關掉：全站的 next/image 本來就加 unoptimized，/_next/image 留著只會被別人拿來轉換圖片", () => {
    expect(nextConfig.images?.unoptimized).toBe(true);
  });

  // 正式站實測 Vercel 的圖片服務在 unoptimized 之後照樣轉換 而且在 proxy 之前就接走 只能靠允許清單擋
  it("Vercel 的圖片服務一張都不能轉：public 底下的每個檔都不在允許轉換的清單裡", async () => {
    const { readdirSync } = await import("node:fs");
    const files = readdirSync(new URL("../../public", import.meta.url), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => `${entry.parentPath.split("/public").pop() ?? ""}/${entry.name}`.replace(/^\/+/, "/"));

    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((file) => hasLocalMatch(nextConfig.images?.localPatterns, file) || hasLocalMatch(nextConfig.images?.localPatterns, `${file}?v=1`))).toEqual([]);
  });
});
