import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { listAccountViews, type ZzzAccountView } from "./accounts";
import { zzzTags } from "./cache-tags";
import { indexFor, type IndexFetch } from "./page-reads";

// 只給頁面用 寫入流程要讀最新資料 直接用 service 的其他檔
// userId 是登入者也是快取 key 別人的帳號 id 當作不存在

export async function cachedAccounts(userId: string): Promise<ZzzAccountView[]> {
  "use cache: remote";
  cacheLife("db");
  cacheTag(zzzTags.accounts);
  return listAccountViews(userId);
}

/**
 * 戰績首頁不存資料庫 參數只有使用者與帳號 id
 * cookie 在函式裡才解密 不進 key 也不進回傳值
 */
export async function cachedIndex(userId: string, accountId: number): Promise<IndexFetch> {
  "use cache: remote";
  // 讀了帳號的 cookie 與 UID 重新連結或換新時跟著重查
  cacheTag(zzzTags.accounts);
  const result = await indexFor(userId, accountId);
  // 資料不公開這類失敗時效期短一點 到 HoYoLAB 打開設定後幾分鐘內就看得到
  if (result.ok) cacheLife("hoyolab");
  else cacheLife("external");
  return result;
}
