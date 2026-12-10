"use client";

import { useEffect, useState } from "react";
import { LIVE_INTERVAL_MS, type LiveReading } from "../lib/countdown";

const NONE: LiveReading = { kind: "none" };

/** 讀不到都回 null 登出後 proxy 把 API 轉到登入頁 拿到的是 HTML 不是 JSON */
export async function readLive(routeId: number): Promise<LiveReading | null> {
  const response = await fetch(`/api/transit/live?route=${routeId}`).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as LiveReading | null;
}

/** active 才問 看不到分頁時不問 免費額度只留給真的在看的時候 */
export function useLiveReading(routeId: number, active: boolean): LiveReading {
  const [reading, setReading] = useState<LiveReading>(NONE);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await readLive(routeId);
      if (!stopped && next) setReading(next);
    };
    void load();
    const timer = setInterval(load, LIVE_INTERVAL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [routeId, active]);

  return active ? reading : NONE;
}
