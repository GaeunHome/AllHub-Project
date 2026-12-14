import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, signSession } from "@/core/auth/session";

const SECRET = "p".repeat(32);
vi.stubEnv("SESSION_SECRET", SECRET);

const { proxy, config } = await import("../proxy");

/** matcher 整段比對 比對到的路徑經過 proxy 要登入 比對不到的是公開的 */
const needsLogin = (pathname: string) => new RegExp(`^${config.matcher[0]}$`).test(pathname);

const requestWith = (token?: string, path = "/twitch") =>
  new NextRequest(`https://hub.example.com${path}`, { headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {} });

describe("proxy", () => {
  it("帶 sub 與 ver 的有效 session_放行（只驗簽章與期限，不查資料庫）", async () => {
    const response = await proxy(requestWith(await signSession({ userId: "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f", version: 1 }, SECRET)));

    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("要登入的圖（場景圖、城市照片、插圖）登入後讓瀏覽器留一週（跟圖示一樣），重新整理時不用一張張問；頁面不加", async () => {
    const token = await signSession({ userId: "6f1c2b9e-3a4d-4c5e-8f70-1a2b3c4d5e6f", version: 1 }, SECRET);

    for (const path of ["/images/scenes/weather-clear-day.svg", "/illustrations/finance/empty.svg"]) {
      const cache = (await proxy(requestWith(token, path))).headers.get("cache-control");
      expect(cache, path).toMatch(/^private, max-age=604800\b/);
    }
    expect((await proxy(requestWith(token, "/savings"))).headers.get("cache-control")).toBeNull();
  });

  it("沒登入時導回登入頁的轉址不能被瀏覽器記住：重新登入後圖還要讀得到", async () => {
    const response = await proxy(requestWith(undefined, "/images/scenes/weather-clear-day.svg"));

    expect(response.status).toBe(307);
    expect(response.headers.get("cache-control") ?? "").not.toMatch(/max-age=[1-9]/);
  });

  it("沒有 cookie_導向 /login", async () => {
    const response = await proxy(requestWith());

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://hub.example.com/login");
  });

  it("舊版 cookie（sub: owner、沒有 ver）_導向 /login 重新登入", async () => {
    const legacy = await new SignJWT({ sub: "owner" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(SECRET));

    const response = await proxy(requestWith(legacy));

    expect(response.status).toBe(307);
  });

  it("robots.txt 不用登入（爬蟲要讀得到才知道不要抓）_其他路徑照樣要登入", () => {
    expect(needsLogin("/robots.txt")).toBe(false);
    expect(needsLogin("/login")).toBe(false);
    expect(needsLogin("/api/cron/twitch:sync")).toBe(false);
    expect(needsLogin("/api/cron/hourly")).toBe(false);
    expect(needsLogin("/robots.txtx")).toBe(true);
    expect(needsLogin("/sw.js")).toBe(false);
    expect(needsLogin("/manifest.webmanifest")).toBe(false);
    expect(needsLogin("/sw.jsx")).toBe(true);
    expect(needsLogin("/api/push")).toBe(true);
    expect(needsLogin("/loginx")).toBe(true);
    expect(needsLogin("/twitch")).toBe(true);
    expect(needsLogin("/")).toBe(true);
  });

  it("註冊頁與使用聲明不用登入（沒有帳號的人要能打開邀請連結）_名稱相近的路徑與管理頁照樣要登入", () => {
    expect(needsLogin("/register")).toBe(false);
    expect(needsLogin("/terms")).toBe(false);
    expect(needsLogin("/registerx")).toBe(true);
    expect(needsLogin("/terms-old")).toBe(true);
    expect(needsLogin("/admin")).toBe(true);
    expect(needsLogin("/account")).toBe(true);
  });

  it("離線頁不用登入（Service Worker 安裝時要存得到，沒網路時也沒有登入可言）_名稱相近的路徑照樣要登入", () => {
    expect(needsLogin("/offline.html")).toBe(false);
    expect(needsLogin("/offline.htmlx")).toBe(true);
    expect(needsLogin("/offline")).toBe(true);
  });

  it("重設密碼頁不用登入（忘記密碼的人登入不了）_名稱相近的路徑照樣要登入", () => {
    expect(needsLogin("/reset-password")).toBe(false);
    expect(needsLogin("/reset-passwordx")).toBe(true);
    expect(needsLogin("/reset")).toBe(true);
  });

  it("登入頁的照片不用登入（登入、註冊與重設密碼頁要載得到）_只排除這個資料夾，其他圖與名稱相近的路徑照樣要登入", () => {
    expect(needsLogin("/auth-photos/taipei-dusk-wide.webp")).toBe(false);
    expect(needsLogin("/auth-photos/LICENSE.md")).toBe(false);
    expect(needsLogin("/auth-photosx/taipei-dusk-wide.webp")).toBe(true);
    expect(needsLogin("/auth-photo/taipei-dusk-wide.webp")).toBe(true);
    expect(needsLogin("/images/auth-photos/taipei-dusk-wide.webp")).toBe(true);
    expect(needsLogin("/images/cities/taipei.webp")).toBe(true);
    expect(needsLogin("/images/scenes/weather-clear-day.svg")).toBe(true);
  });

  // 全站都用 unoptimized 用不到這個端點 正式站實測 Vercel 平台在 unoptimized 之後照樣會轉換
  it("圖片轉換端點 /_next/image 要登入（網站用不到它，開著會讓外人不用登入就用掉轉換額度）_打包好的靜態檔照樣不用登入", () => {
    expect(needsLogin("/_next/image")).toBe(true);
    expect(needsLogin("/_next/static/chunks/main.js")).toBe(false);
    expect(needsLogin("/favicon.ico")).toBe(false);
  });

  it("驗證碼圖片不用登入（登入與註冊頁要載得到）_名稱相近的路徑照樣要登入", () => {
    expect(needsLogin("/api/auth/captcha")).toBe(false);
    expect(needsLogin("/api/auth/captchax")).toBe(true);
    expect(needsLogin("/api/auth")).toBe(true);
    expect(needsLogin("/api/authx/captcha")).toBe(true);
  });

  it("proxy 不 import 資料庫（維持 edge 可用）", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8") + readFileSync(new URL("../core/auth/session.ts", import.meta.url), "utf8");

    expect(source).not.toMatch(/core\/db|drizzle|postgres|node:/);
  });
});
