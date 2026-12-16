import type { CacheTag } from "@/core/cache";

/**
 * 一張表一個 tag 讀取標上讀到的表 寫入讓改到的表失效
 * HoYoLAB 的資料讀了帳號的 cookie 與 UID 所以也標帳號的 tag
 */
export const zzzTags = {
  accounts: "zzz:accounts",
  /** 自動兌換試過的兌換碼 */
  redeemCodes: "zzz:redeem-codes",
  /** HoYoLAB 上今天簽了沒 簽到後讓它失效 不用動帳號的 tag */
  checkin: "zzz:checkin",
  /** HoYoWiki 這類公開資料 不依附帳號 沒有寫入點 靠效期更新 */
  external: "zzz:external",
} as const satisfies Record<string, CacheTag<"zzz">>;
