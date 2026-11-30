import { describe, expect, it, vi } from "vitest";
import { leaveThisPhone, pushSupport, registerServiceWorker } from "../push-client";

const fakeBrowser = (userAgent: string, capable: boolean) => {
  vi.stubGlobal("navigator", { userAgent, ...(capable ? { serviceWorker: {} } : {}) });
  vi.stubGlobal("window", capable ? { PushManager: class {}, Notification: class {} } : {});
};

describe("pushSupport：畫面要說明下一步", () => {
  it("還沒加到主畫面的 iPhone：請他先加到主畫面", () => {
    fakeBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", false);

    expect(pushSupport()).toBe("install");
  });

  it("從主畫面打開的 iPhone 與 Android 的 Chrome：可以開", () => {
    fakeBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", true);
    expect(pushSupport()).toBe("ready");

    fakeBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/130", true);
    expect(pushSupport()).toBe("ready");
  });

  it("其他不支援的瀏覽器：直接說不支援", () => {
    fakeBrowser("Mozilla/5.0 (X11; Linux x86_64)", false);

    expect(pushSupport()).toBe("unsupported");
  });
});

describe("registerServiceWorker：登入後的頁面都註冊，沒網路時才有離線頁", () => {
  /** 會被呼叫到的都是 spy 推播的訂閱與通知權限都不能碰 */
  function fakeWorkerBrowser(register = vi.fn<(url: string) => Promise<object>>(async () => ({}))) {
    const subscribe = vi.fn();
    const requestPermission = vi.fn(async () => "granted");
    vi.stubGlobal("navigator", { serviceWorker: { register, ready: Promise.resolve({ pushManager: { subscribe, getSubscription: vi.fn(async () => null) } }) } });
    vi.stubGlobal("Notification", { permission: "default", requestPermission });
    return { register, subscribe, requestPermission };
  }

  it("只註冊 /sw.js：不跟瀏覽器要通知權限，也不建立推播訂閱（手機通知照舊在通知頁按開啟才訂閱）", async () => {
    const { register, subscribe, requestPermission } = fakeWorkerBrowser();

    await registerServiceWorker();

    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("註冊失敗（隱私模式、瀏覽器擋掉）不丟錯，只是沒有離線頁，頁面照常", async () => {
    fakeWorkerBrowser(vi.fn(async () => Promise.reject(new DOMException("blocked", "SecurityError"))));

    await expect(registerServiceWorker()).resolves.toBeUndefined();
  });

  it("不支援 Service Worker 的瀏覽器：什麼都不做", async () => {
    vi.stubGlobal("navigator", {});

    await expect(registerServiceWorker()).resolves.toBeUndefined();
  });
});

describe("leaveThisPhone：登出不能被卡住", () => {
  it("關通知失敗時照樣往下登出", async () => {
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: () => Promise.reject(new Error("壞了")) } });

    await expect(leaveThisPhone()).resolves.toBeUndefined();
  });
});
