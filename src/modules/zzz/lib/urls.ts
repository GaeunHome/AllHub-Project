// 站內的絕區零頁與 HoYoLAB 的網址 web 與 service 都不能讀模組根目錄的 info.ts 寫在這裡

export const ZZZ_HREF = "/zzz";

/** 頁面一次只看一個帳號 選擇放在網址參數 */
export const accountHref = (accountId: number) => `${ZZZ_HREF}?account=${accountId}`;

// 下面是之後的簽到與兌換要用的 照社群整理的 還沒用真實帳號驗證

/** 每日簽到的活動 簽到要帶 x-rpc-signgame: zzz */
export const CHECKIN_ACT_ID = "e202406031448091";
export const CHECKIN_BASE = "https://sg-public-api.hoyolab.com/event/luna/zzz/os";

/** 兌換碼 game_biz 是 nap_global Origin 是官方兌換頁 */
export const REDEEM_URL = "https://public-operation-nap.hoyoverse.com/common/apicdkey/api/webExchangeCdkeyRisk";
export const GIFT_PAGE = "https://zenless.hoyoverse.com";

/** 社群整理的兌換碼清單 */
export const CODES_URL = "https://hoyo-codes.seria.moe/codes?game=nap";
