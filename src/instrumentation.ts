// 各模組印的錯誤與警告另外存進資料庫 Vercel 免費方案的 log 留不久
// edge 沒有資料庫連線 build 時印的不是正式站的事
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { installLogCapture } = await import("./core/logs/install");
  installLogCapture();
}
