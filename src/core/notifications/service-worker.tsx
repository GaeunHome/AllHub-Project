"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "./push-client";

/** 放在 AppShell 登入後的每一頁都註冊 Service Worker 加到主畫面後沒網路時看得到離線頁 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    void registerServiceWorker();
  }, []);
  return null;
}
