// 絕區零的假 HoYoLAB 特殊的 cookie 見 docs/development.md
// 角色查詢只回 game_biz=nap_global 的 帳號密碼登入與換新兩個遊戲共用 誰先載入誰回應

const ok = (data) => ({ retcode: 0, message: "OK", data });
const expired = { retcode: -100, message: "Please login", data: null };
const notPublic = { retcode: 10102, message: "Data is not public for the user", data: null };
const hasCookieKey = (cookie, key) => new RegExp(`(?:^|;)\\s*${key}=[^;\\s]`).test(cookie);

const IMG = "https://act-webstatic.hoyoverse.com/darkmatter/nap/mock";
const SMALL_UID = "1000000002";

/**
 * 台港澳服的 UID 跟著 ltuid_v2 變 不同的人連到不同的遊戲帳號
 * 同一個 ltuid_v2 同一個 UID 用來測已被別人連結
 */
const mainUidOf = (cookie) => {
  const ltuid = /ltuid_v2=(\d+)/.exec(cookie)?.[1];
  return ltuid ? `17${ltuid.padStart(8, "0").slice(-8)}` : "1700000001";
};

/** 欄位依 genshin.py 的 ZZZUserStats 小號只有兩個代理人 */
function index(roleId) {
  const small = roleId === SMALL_UID;
  return {
    stats: {
      active_days: small ? 3 : 212,
      avatar_num: small ? 2 : 24,
      world_level_name: small ? "繩網信譽 5" : "繩網信譽 50",
      cur_period_zone_layer_count: small ? 0 : 7,
      buddy_num: small ? 1 : 15,
      commemorative_coins_list: [],
      achievement_count: small ? 4 : 438,
      climbing_tower_layer: 0,
    },
    avatar_list: [],
    buddy_list: [],
    cur_head_icon_url: `${IMG}/head/${roleId}.png`,
  };
}

// 帳號密碼登入 帳號密碼用 HoYoverse 的公鑰加密過 假伺服器解不開
// 不看帳號密碼 依帶了哪一種驗證走下一步 圖形驗證 email 驗證 成功
const MOCK_AIGIS = JSON.stringify({ session_id: "mock-session", mmt_type: 1, data: JSON.stringify({ success: 1, gt: "mock-captcha", risk_type: "slide", use_v4: true }) });
const MOCK_TICKET = "mock-ticket";
const MOCK_VERIFY = JSON.stringify({ risk_ticket: "mock-risk", verify_str: JSON.stringify({ ticket: MOCK_TICKET, verify_type: "email" }) });
const MOCK_EMAIL_CODE = "123456";
const verifiedTickets = new Set();
/** 每次換新拿到不同的 token 看得出換過 */
let tokenSerial = 0;

function appLogin(req, json) {
  if (req.headers["x-rpc-verify"]) {
    if (!verifiedTickets.has(MOCK_TICKET)) return json(200, { retcode: -3239, message: "", data: null }, { "x-rpc-verify": MOCK_VERIFY });
    verifiedTickets.delete(MOCK_TICKET);
    return json(200, ok({ token: { token_type: 1, token: "v2_mock_stoken" }, user_info: { aid: "1", mid: "mock_mid", account_name: "mock" } }));
  }
  if (req.headers["x-rpc-aigis"]?.startsWith("mock-session;")) return json(200, { retcode: -3239, message: "", data: null }, { "x-rpc-verify": MOCK_VERIFY });
  return json(200, { retcode: -3101, message: "", data: null }, { "x-rpc-aigis": MOCK_AIGIS });
}

/** static.geetest.com 的 gt4.js 按一下按鈕就算通過 */
const FAKE_GEETEST = `window.initGeetest4 = function (config, ready) {
  var handlers = {};
  var button;
  var captcha = {
    appendTo: function (target) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "btn-secondary";
      button.textContent = "假的圖形驗證（" + config.riskType + "）：按這裡通過";
      button.onclick = function () { if (handlers.success) handlers.success(); };
      target.appendChild(button);
    },
    onSuccess: function (fn) { handlers.success = fn; },
    onError: function (fn) { handlers.error = fn; },
    getValidate: function () { return { lot_number: "mock-lot", pass_token: "mock-pass", gen_time: "1700000000", captcha_output: "mock-output" }; },
    destroy: function () { if (button) button.remove(); },
  };
  setTimeout(function () { ready(captcha); }, 0);
};
`;

export function handle({ req, url, body, json, text, image }) {
  const cookie = req.headers.cookie ?? "";
  const isExpired = cookie.includes("ltoken_v2=expired");
  if (url.pathname === "/account/binding/api/getUserGameRolesByCookie") {
    if (url.searchParams.get("game_biz") !== "nap_global") return false;
    if (isExpired) return json(200, expired);
    const main = { game_biz: "nap_global", region: "prod_gf_sg", game_uid: mainUidOf(cookie), nickname: "繩匠", level: 50, region_name: "TW, HK, MO", is_chosen: false, region_name_en: "TW, HK, MO" };
    const small = { game_biz: "nap_global", region: "prod_gf_us", game_uid: SMALL_UID, nickname: "小號", level: 6, region_name: "America", is_chosen: false, region_name_en: "America" };
    return json(200, ok({ list: /ltuid_v2=2/.test(cookie) ? [main, small] : [main] }));
  }
  if (url.pathname === "/event/game_record_zzz/api/zzz/index") {
    if (isExpired) return json(200, expired);
    if (cookie.includes("ltoken_v2=private")) return json(200, notPublic);
    return json(200, ok(index(url.searchParams.get("role_id") ?? "")));
  }
  if (url.pathname === "/account/ma-passport/api/appLoginByPassword" && req.method === "POST") return appLogin(req, json);
  if (url.pathname === "/account/ma-verifier/api/verifyActionTicketPartly" && req.method === "POST") {
    const { action_ticket: ticket, email_captcha: code } = JSON.parse(body || "{}");
    if (ticket !== MOCK_TICKET || code !== MOCK_EMAIL_CODE) return json(200, { retcode: -3205, message: "Invalid verification code", data: null });
    verifiedTickets.add(ticket);
    return json(200, ok(null));
  }
  if (url.pathname === "/account/ma-passport/token/getBySToken" && req.method === "POST") {
    if (!hasCookieKey(cookie, "stoken") || cookie.includes("stoken=expired")) return json(200, expired);
    tokenSerial += 1;
    return json(200, ok({ tokens: [{ token_type: 2, token: `v2_mock_lt_${tokenSerial}` }, { token_type: 4, token: `v2_mock_ct_${tokenSerial}` }] }));
  }
  if (url.pathname === "/v4/gt4.js") return text(200, FAKE_GEETEST, "application/javascript");

  // 圖片 CDN act-webstatic.hoyoverse.com 遊戲頭像會被裁成圓形 每個 UID 的字與顏色不同
  if (url.pathname.startsWith("/darkmatter/nap/mock/")) {
    const [kind, file = ""] = url.pathname.slice("/darkmatter/nap/mock/".length).split("/");
    const key = file.replace(/\.png$/, "");
    if (kind === "head") return image(`繩${key.slice(-2)}`, { width: 128, height: 128 });
    return image(kind, { width: 96, height: 96 });
  }

  return false;
}
