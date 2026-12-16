import "server-only";
import { after } from "next/server";
import { createLogCapture, wrapConsole } from "./capture";
import { writeLog } from "./store";

let installed = false;

/**
 * 請求裡交給 after() 回應送出後還會跑完
 * 排程外或快取函式裡拿不到請求 after() 會丟錯 就直接送出去
 */
function schedule(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    void task();
  }
}

/** instrumentation 的 register() 在每個伺服器實例啟動時呼叫一次 */
export function installLogCapture(): void {
  if (installed) return;
  installed = true;
  wrapConsole(console, createLogCapture({ write: (entry) => writeLog(entry), schedule }));
}
