// 站內的絕區零頁與 HoYoLAB 的網址 web 與 service 都不能讀模組根目錄的 info.ts 寫在這裡

export const ZZZ_HREF = "/zzz";

/** 頁面一次只看一個帳號 選擇放在網址參數 */
export const accountHref = (accountId: number) => `${ZZZ_HREF}?account=${accountId}`;

/** 代理人詳情 帳號也放在網址參數 */
export const agentHref = (accountId: number, agentId: number) => `${ZZZ_HREF}/agents/${agentId}?account=${accountId}`;

/** 調頻紀錄 看哪個頻段也放在網址參數 重新整理也保留 */
export const signalsHref = (accountId: number, channelId?: number) => `${ZZZ_HREF}/signals?account=${accountId}${channelId === undefined ? "" : `&channel=${channelId}`}`;

// 簽到與兌換照社群整理的 還沒用真實帳號驗證

/** 每日簽到的活動 簽到要帶 x-rpc-signgame: zzz */
export const CHECKIN_ACT_ID = "e202406031448091";
export const CHECKIN_BASE = "https://sg-public-api.hoyolab.com/event/luna/zzz/os";

/** 簽到的通知連到 HoYoLAB 的簽到頁 */
export const CHECKIN_PAGE = `https://act.hoyolab.com/bbs/event/signin/zzz/${CHECKIN_ACT_ID}.html?act_id=${CHECKIN_ACT_ID}`;

/** 兌換碼 game_biz 是 nap_global Origin 是官方兌換頁 */
export const REDEEM_URL = "https://public-operation-nap.hoyoverse.com/common/apicdkey/api/webExchangeCdkeyRisk";
export const GIFT_PAGE = "https://zenless.hoyoverse.com";

/** 社群整理的兌換碼清單 */
export const CODES_URL = "https://hoyo-codes.seria.moe/codes?game=nap";
