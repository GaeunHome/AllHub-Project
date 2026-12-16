// 絕區零的假 HoYoLAB 特殊的 cookie 見 docs/development.md
// 角色查詢只回 game_biz=nap_global 的 帳號密碼登入與換新兩個遊戲共用 誰先載入誰回應

const ok = (data) => ({ retcode: 0, message: "OK", data });
const expired = { retcode: -100, message: "Please login", data: null };
const notPublic = { retcode: 10102, message: "Data is not public for the user", data: null };
const hasCookieKey = (cookie, key) => new RegExp(`(?:^|;)\\s*${key}=[^;\\s]`).test(cookie);

const IMG = "https://act-webstatic.hoyoverse.com/darkmatter/nap/mock";
const SMALL_UID = "1000000002";
const signedLtuids = new Set();
/** 每個 UID 兌換過的碼與上次兌換的時間 模擬已兌換與 5 秒冷卻 */
const redeemed = new Map();
const lastRedeemAt = new Map();

// 代理人 欄位依 genshin.py 的 ZZZPartialAgent 編號照 lib/game-icons.ts
// 儀玄的子屬性 2 沒有圖示 看得到退回文字 每個代理人的音擎與驅動光碟不同
const AGENTS = [
  { id: 1191, name: "艾蓮", element: 202, sub: 0, profession: 1, rarity: "S", level: 60, rank: 1, weapon: [14119, "深海訪客"], sets: ["啄木鳥電音", "極地重金屬"] },
  { id: 1091, name: "星見雅", element: 202, sub: 1, profession: 3, rarity: "S", level: 60, rank: 2, weapon: [14109, "霰落星殿"], sets: ["折枝劍歌", "啄木鳥電音"] },
  { id: 1241, name: "朱鳶", element: 205, sub: 0, profession: 1, rarity: "S", level: 50, rank: 0, weapon: [14124, "防暴者VI型"], sets: ["混沌重金屬", "啄木鳥電音"] },
  { id: 1371, name: "儀玄", element: 205, sub: 2, profession: 6, rarity: "S", level: 60, rank: 0, weapon: [14137, "青溟籠舍"], sets: ["雲巋如我", "啄木鳥電音"] },
  { id: 1151, name: "珂蕾妲", element: 201, sub: 0, profession: 2, rarity: "S", level: 50, rank: 3, weapon: [14115, "地獄火鍛"], sets: ["震星迪斯可", "自由藍調"] },
  { id: 1011, name: "安比", element: 203, sub: 0, profession: 2, rarity: "A", level: 60, rank: 6, weapon: [13011, "恆等式・本源"], sets: ["震星迪斯可", "雷暴重金屬"] },
  { id: 1031, name: "妮可", element: 205, sub: 0, profession: 4, rarity: "A", level: 50, rank: 6, weapon: [13103, "家政員"], sets: ["搖擺爵士", "混沌重金屬"] },
  { id: 1131, name: "蒼角", element: 202, sub: 0, profession: 4, rarity: "A", level: 40, rank: 2, weapon: [13114, "含羞惡面"], sets: ["搖擺爵士", "極地重金屬"] },
  { id: 1071, name: "可琳", element: 200, sub: 0, profession: 1, rarity: "A", level: 30, rank: 1, weapon: [13101, "加農轉子"], sets: ["獠牙重金屬", "啄木鳥電音"] },
  { id: 1381, name: "凱撒", element: 200, sub: 0, profession: 5, rarity: "S", level: 60, rank: 0, weapon: [14138, "玉壺青冰"], sets: ["原始朋克", "震星迪斯可"] },
];
/** 小號只有兩個代理人 */
const SMALL_ROSTER = [AGENTS[5], AGENTS[6]];
const rosterOf = (roleId) => (roleId === SMALL_UID ? SMALL_ROSTER : AGENTS);

const basicOf = (agent) => ({
  id: agent.id,
  level: agent.level,
  name_mi18n: agent.name,
  full_name_mi18n: agent.name,
  element_type: agent.element,
  sub_element_type: agent.sub,
  camp_name_mi18n: "狡兔屋",
  avatar_profession: agent.profession,
  rarity: agent.rarity,
  group_icon_path: `${IMG}/group/${agent.id}.png`,
  hollow_icon_path: `${IMG}/hollow/${agent.id}.png`,
  rank: agent.rank,
  is_chosen: false,
  role_square_url: `${IMG}/square/${agent.id}.png`,
});

const STATS = [
  ["生命值", 1, "7673", "+2128", "9801"],
  ["攻擊力", 2, "938", "+1631", "2569"],
  ["防禦力", 3, "607", "+46", "653"],
  ["衝擊力", 4, "93", "", "93"],
  ["暴擊率", 5, "19.4%", "+42%", "61.4%"],
  ["暴擊傷害", 6, "50%", "+98%", "148%"],
  ["異常掌控", 7, "94", "", "94"],
  ["異常精通", 8, "93", "+36", "129"],
  ["穿透率", 9, "0%", "", "0%"],
  ["能量自動回復", 11, "1.2", "", "1.2"],
];
const SKILL_LEVELS = [[0, 12], [1, 10], [2, 11], [3, 12], [5, 7], [6, 9]];
/** 六個位置的主屬性 第四到六格看位置 */
const DISC_MAINS = [["生命值", "2200"], ["攻擊力", "316"], ["防禦力", "184"], ["暴擊率", "24%"], ["冰屬性傷害加成", "30%"], ["攻擊力", "30%"]];
/** 副屬性的名稱 編號與單位 驅動光碟用長編號 照社群整理的米游社回應 */
const DISC_SUBS = [["暴擊率", 20103, "%"], ["暴擊傷害", 21103, "%"], ["攻擊力", 12102, "%"], ["穿透值", 23203, ""], ["生命值", 11103, ""], ["異常精通", 31203, ""]];
/** HoYoLAB 照代理人的養成方案給的有效詞條 百分比的 name 跟固定值一樣 full_name 才分得出來 */
const EFFECTIVE = [["暴擊率", 20103, "暴擊率"], ["暴擊傷害", 21103, "暴擊傷害"], ["攻擊力", 12102, "攻擊力百分比"]];

/** 每個位置四條副屬性 level 含初始那一次 add 是強化次數 有效詞條照上面的方案 */
function discOf(agent, slot) {
  const set = agent.sets[slot <= 4 ? 0 : 1];
  const subs = [0, 1, 2, 3].map((i) => {
    const [name, id, unit] = DISC_SUBS[(slot + i) % DISC_SUBS.length];
    const level = 1 + ((slot + i) % 3);
    const valid = EFFECTIVE.some(([, effective]) => effective === id);
    return { property_name: name, property_id: id, base: unit ? `${(2.4 * level).toFixed(1)}%` : String(9 * level), level, valid, system_id: Math.floor(id / 100), add: level - 1 };
  });
  return {
    id: agent.id * 10 + slot,
    level: 15,
    name: `${set}[${slot}]`,
    icon: `${IMG}/disc/${encodeURIComponent(set)}.png`,
    rarity: "S",
    equipment_type: slot,
    main_properties: [{ property_name: DISC_MAINS[slot - 1][0], property_id: 10000 + slot, base: DISC_MAINS[slot - 1][1] }],
    properties: subs,
    equip_suit: { suit_id: agent.id * 100 + (slot <= 4 ? 1 : 2), name: set, own: slot <= 4 ? 4 : 2, desc1: `${set}的兩件效果：<color=#2BAD00>攻擊力提高 10%</color>。`, desc2: `${set}的四件效果：普通攻擊命中時……` },
  };
}

// 星見雅穿著造型 戰績的胸像換成造型的 百科有同名造型的立繪
const SKIN_OF = { 1091: "銀庭花信" };
// 凱撒還沒有百科頁 畫面退回戰績的胸像
const NO_WIKI = new Set([1381]);
const WIKI_IMG = "https://act-upload.hoyoverse.com/event-ugc-hoyowiki/mock";

const skinListOf = (agent) =>
  SKIN_OF[agent.id]
    ? [
        { skin_id: 1, skin_name: agent.name, skin_vertical_painting_url: `${IMG}/vertical/${agent.id}.png`, is_original: true },
        { skin_id: 3, skin_name: SKIN_OF[agent.id], skin_vertical_painting_url: `${IMG}/vertical/${agent.id}-skin.png`, is_original: false },
      ]
    : [];

/** 百科的畫廊 艾蓮的標題是角色立繪 其他人是官方立繪 跟真的一樣每個人不同 */
function wikiPageOf(agent) {
  const list = [
    { key: agent.id === 1191 ? "角色立繪" : "官方立繪", img: `${WIKI_IMG}/${agent.id}.png`, imgDesc: "<p>立繪</p>", id: `gallery_character${agent.id}` },
    ...(SKIN_OF[agent.id] ? [{ key: `${agent.name}·${SKIN_OF[agent.id]} 立繪`, img: `${WIKI_IMG}/${agent.id}-skin.png`, imgDesc: "", id: `gallery_character${agent.id}1` }] : []),
    { key: "待機動畫", img: `${WIKI_IMG}/${agent.id}-idle.gif`, imgDesc: "", id: `gallery_character${agent.id}2` },
  ];
  return {
    page: {
      id: String(agent.id),
      name: agent.name,
      modules: [
        { name: "屬性", components: [{ component_id: "baseInfo", data: "{}" }] },
        { name: "畫廊", components: [{ component_id: "gallery_character", data: JSON.stringify({ pic: `${WIKI_IMG}/${agent.id}-card.png`, list }) }] },
      ],
    },
  };
}

/** 安比少一件驅動光碟 看得到沒有裝備的格子 */
function detailOf(agent) {
  const slots = agent.id === 1011 ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6];
  const equip = slots.map((slot) => discOf(agent, slot));
  return {
    ...basicOf(agent),
    role_vertical_painting_url: `${IMG}/vertical/${agent.id}${SKIN_OF[agent.id] ? "-skin" : ""}.png`,
    skin_list: skinListOf(agent),
    vertical_painting_color: agent.element === 201 ? "#8A3B26" : agent.element === 205 ? "#5B2C6F" : "#2E5FAE",
    properties: STATS.map(([property_name, property_id, base, add, final]) => ({ property_name, property_id, base, add, final })),
    skills: SKILL_LEVELS.map(([skill_type, level]) => ({ level, skill_type, items: [] })),
    weapon: {
      id: agent.weapon[0],
      level: 60,
      name: agent.weapon[1],
      star: 1 + (agent.id % 5),
      icon: `${IMG}/weapon/${agent.weapon[0]}.png`,
      rarity: agent.rarity,
      main_properties: [{ property_name: "基礎攻擊力", property_id: 12101, base: "713" }],
      properties: [{ property_name: "暴擊率", property_id: 20103, base: "24%" }],
      talent_title: "音擎效果",
      talent_content: `${agent.weapon[1]}的效果：<color=#2BAD00>暴擊率提高 10%</color>。\n命中時再提高……`,
      profession: agent.profession,
    },
    equip,
    rank: agent.rank,
    ranks: [],
    equip_plan_info: planOf(agent, equip),
  };
}

/**
 * HoYoLAB 自己算的驅動光碟評分 欄位與代碼照公開的國際服真實回應
 * 星見雅是 S+ 蒼角是還沒評分的 ER_Default 可琳只有 type
 */
function planOf(agent, equip) {
  if (agent.id === 1071) return { type: 1 };
  const hits = equip.flatMap((disc) => disc.properties).reduce((sum, sub) => sum + (sub.valid ? sub.level : 0), 0);
  const rating = agent.id === 1131 ? "ER_Default" : agent.id === 1091 ? "ER_S_Plus" : hits >= 26 ? "ER_S" : hits >= 20 ? "ER_A" : "ER_B";
  return {
    type: 1,
    valid_property_cnt: hits,
    plan_only_special_property: false,
    equip_rating: rating,
    equip_rating_score: rating === "ER_Default" ? 0 : Math.round(hits * 321) / 100,
    plan_effective_property_list: EFFECTIVE.map(([name, id, fullName]) => ({ id, name, full_name: fullName, system_id: Math.floor(id / 100), is_select: true })),
  };
}

/** 照現在的月份 每天一格獎勵 */
function checkinHome() {
  const month = new Date().getMonth() + 1;
  const names = [["菲林底片", 20], ["丁尼", 4000], ["音擎能源模組", 2], ["實戰模擬", 3], ["菲林底片", 20], ["丁尼", 6000], ["加密母帶", 1]];
  return {
    month,
    awards: Array.from({ length: 28 }, (_, i) => {
      const [name, cnt] = names[i % names.length];
      return { icon: `${IMG}/reward/${i % names.length}.png`, name, cnt };
    }),
    biz: "nap",
    resign: false,
  };
}

/**
 * 社群的兌換碼清單 照 hoyo-codes 的格式
 * GIFT 開頭的成功 OMEGA 無效 EXPIRED 開頭過期
 */
const PUBLIC_CODES = [
  { id: 705, code: "GIFTZZZ2026", status: "OK", game: "nap", rewards: "60 Polychrome" },
  { id: 704, code: "GIFTLIVESTREAMZZZ", status: "OK", game: "nap", rewards: "100 Polychrome and 30,000 Dennies" },
  { id: 581, code: "OMEGA", status: "OK", game: "nap", rewards: "60 Polychrome" },
  { id: 300, code: "EXPIREDZZZ1", status: "OK", game: "nap", rewards: "" },
];

/**
 * 兌換的路徑跟星穹鐵道的假服務一樣 誰先載入誰回應 所以規則也一樣
 * GIFT STARRAILGIFT 成功 USED 已兌換 EXPIRED 過期 LEVEL 等級不足 RISK 要求驗證 其他無效 5 秒內太頻繁
 */
function redeem({ cdkey = "", uid = "" }, isExpired) {
  if (isExpired) return { retcode: -1071, message: "Please log in", data: null };
  const now = Date.now();
  if (now - (lastRedeemAt.get(uid) ?? 0) < 5000) return { retcode: -2016, message: "Redemption in cooldown", data: null };
  lastRedeemAt.set(uid, now);
  const used = redeemed.get(uid) ?? new Set();
  if (cdkey.startsWith("USED") || used.has(cdkey)) return { retcode: -2017, message: "Redemption code has been used", data: null };
  if (cdkey.startsWith("EXPIRED")) return { retcode: -2001, message: "Redemption code has expired", data: null };
  if (cdkey.startsWith("LEVEL")) return { retcode: -2021, message: "Trailblaze Level too low", data: null };
  if (cdkey.startsWith("RISK")) return { retcode: 10035, message: "Verification required", data: null };
  if (cdkey === "STARRAILGIFT" || cdkey.startsWith("GIFT")) {
    used.add(cdkey);
    redeemed.set(uid, used);
    return { retcode: 0, message: "OK", data: { msg: "兌換成功" } };
  }
  return { retcode: -2003, message: "Invalid redemption code", data: null };
}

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

// 調頻統計 數字照真的寫成字串 每個頻段列出的 S 花的抽數加起來等於總抽數減已墊
// 常駐目前版本的 S 官方不提供 所以少列一個 獨家 2.0 那次歪了
const SIGNAL_VERSION = "3.3";
const sRank = (name, count, sort, isUp, kind = "Agent") => ({
  item_id: String(sort),
  name,
  icon: `${IMG}/srank/${encodeURIComponent(name)}.png`,
  item_type: kind,
  rarity: "S",
  count: String(count),
  sort: String(sort),
  is_up: isUp,
  up_tag: "UP_TAG_NONE",
  record_time: String(1_792_553_604 - (300 - sort) * 3600),
});
const SIGNAL_CHANNELS = [
  {
    type: "GACHA_TYPE_CHARACTER_UP", id: 2, total: 213, s: 3, up: 2, pity: 23, hard: 90,
    current: [{ state: "GACHA_STATE_IN_PROGRESS", records: [] }, { state: "GACHA_STATE_ENDED", records: [sRank("儀玄", 77, 190, true)] }],
    history: { "3.2": [sRank("艾蓮", 70, 113, true)], "2.0": [sRank("11號", 43, 43, false)] },
    versions: ["3.3", "3.2", "3.1", "2.0"],
  },
  { type: "GACHA_TYPE_WEAPON_UP", id: 3, total: 50, s: 1, up: 1, pity: 12, hard: 80, current: [{ state: "GACHA_STATE_IN_PROGRESS", records: [sRank("青溟籠舍", 38, 38, true, "Weapon")] }], history: {}, versions: ["3.3", "3.2"] },
  { type: "GACHA_TYPE_BANGBOO", id: 5, total: 52, s: 1, up: 1, pity: 12, hard: 80, current: [{ state: "", records: [sRank("阿全", 40, 40, true, "Bangboo")] }], history: {}, versions: ["3.3"] },
  { type: "GACHA_TYPE_PERMANENT", id: 1, total: 160, s: 2, up: 0, pity: 20, hard: 90, current: [], history: { "3.1": [sRank("珂蕾妲", 72, 72, false)] }, versions: ["3.3", "3.1"] },
];
const TICKETS = [
  ["GACHA_TICKET_TYPE_RECHARGE_MONOCHROME", 160],
  ["GACHA_TICKET_TYPE_POLYCHROME", 1600],
  ["GACHA_TICKET_TYPE_ENCRYPTED_MASTER_TAPE", 12],
  ["GACHA_TICKET_TYPE_MASTER_TAPE", 3],
  ["GACHA_TICKET_TYPE_BOOPON", 5],
];
const pool = (channel, version, phase) => ({
  gacha_type: channel.type,
  gacha_state: phase?.state ?? "GACHA_STATE_ENDED",
  version,
  start_ts: phase ? "1794369600" : "0",
  end_ts: phase ? "1796108399" : "0",
  cur_item_list: [],
  cur_records: phase ? phase.records : channel.history[version],
});

function signalStat(path, params) {
  if (path === "index") {
    return {
      cur_ver: SIGNAL_VERSION,
      total_gacha_count: String(SIGNAL_CHANNELS.reduce((sum, row) => sum + row.total, 0)),
      total_s_count: String(SIGNAL_CHANNELS.reduce((sum, row) => sum + row.s, 0)),
      cur_tickets: TICKETS.map(([ticket_type, count]) => ({ ticket_type, ticket_cnt: String(count) })),
      type_stats: SIGNAL_CHANNELS.map((row) => ({
        gacha_type: row.type,
        total_count: String(row.total),
        s_count: String(row.s),
        up_count: String(row.up),
        avr_up_count: row.up > 0 ? (row.total / row.up).toFixed(1) : "0",
        next_s_cur_times: row.pity,
        new_s_max_times: row.hard - row.pity,
        has_data_vers: row.versions,
      })),
    };
  }
  const channel = SIGNAL_CHANNELS.find((row) => String(row.id) === params.get("gacha_type"));
  if (!channel) return { list: [] };
  if (path === "cur_pool_stat") return { cur_ver: SIGNAL_VERSION, list: channel.current.map((phase) => pool(channel, SIGNAL_VERSION, phase)) };
  const versions = (params.get("vers") ?? "").split(",").filter((version) => channel.history[version]);
  return { list: versions.map((version) => pool(channel, version, null)) };
}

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
  if (url.pathname === "/event/game_record_zzz/api/zzz/note") {
    if (isExpired) return json(200, expired);
    const small = url.searchParams.get("role_id") === SMALL_UID;
    return json(
      200,
      ok({
        energy: { progress: { max: 240, current: small ? 60 : 182 }, restore: small ? 64_800 : 20_880, day_type: 1, hour: 4, minute: 0 },
        vitality: { max: 400, current: small ? 100 : 300 },
        vhs_sale: { sale_state: small ? "SaleStateDone" : "SaleStateDoing" },
        card_sign: small ? "CardSignDone" : "CardSignNo",
        bounty_commission: { num: 2, total: 4, refresh_time: 172_800 },
        survey_points: { num: 3000, total: 8000, is_max_level: false },
        abyss_refresh: 259_200,
        weekly_task: small ? null : { refresh_time: 259_200, cur_point: 800, max_point: 1300 },
      }),
    );
  }
  if (url.pathname === "/event/game_record_zzz/api/zzz/avatar/basic") {
    if (isExpired) return json(200, expired);
    if (cookie.includes("ltoken_v2=private")) return json(200, notPublic);
    return json(200, ok({ avatar_list: rosterOf(url.searchParams.get("role_id")).map(basicOf) }));
  }
  if (url.pathname === "/event/game_record_zzz/api/zzz/avatar/info") {
    if (isExpired) return json(200, expired);
    if (cookie.includes("ltoken_v2=private")) return json(200, notPublic);
    const ids = url.searchParams.getAll("id_list[]").map(Number);
    const list = rosterOf(url.searchParams.get("role_id")).filter((agent) => ids.includes(agent.id));
    const avatarWiki = Object.fromEntries(list.filter((agent) => !NO_WIKI.has(agent.id)).map((agent) => [String(agent.id), `https://wiki.hoyolab.com/pc/zzz/entry/${agent.id}`]));
    return json(200, ok({ avatar_list: list.map(detailOf), equip_wiki: {}, weapon_wiki: {}, avatar_wiki: avatarWiki, strategy_wiki: {}, cultivate_index: {}, cultivate_equip: {} }));
  }
  if (url.pathname === "/event/luna/zzz/os/info") {
    if (isExpired) return json(200, expired);
    const ltuid = /ltuid_v2=(\d+)/.exec(cookie)?.[1] ?? "?";
    return json(200, ok({ total_sign_day: signedLtuids.has(ltuid) ? 14 : 13, today: new Date().toISOString().slice(0, 10), is_sign: signedLtuids.has(ltuid), is_sub: false, region: "", sign_cnt_missed: 0, short_sign_day: 0 }));
  }
  if (url.pathname === "/event/luna/zzz/os/home") return json(200, ok(checkinHome()));
  if (url.pathname === "/event/luna/zzz/os/sign" && req.method === "POST") {
    if (isExpired) return json(200, expired);
    const ltuid = /ltuid_v2=(\d+)/.exec(cookie)?.[1] ?? "?";
    if (signedLtuids.has(ltuid)) return json(200, { retcode: -5003, message: "Traveler, you've already checked in today~", data: null });
    signedLtuids.add(ltuid);
    return json(200, ok({ code: "ok", gt_result: { risk_code: 0, gt: "", challenge: "", success: 0, is_risk: false } }));
  }
  if (url.pathname === "/common/apicdkey/api/webExchangeCdkeyRisk" && req.method === "POST") return json(200, redeem(JSON.parse(body || "{}"), isExpired));
  // hoyo-codes.seria.moe
  if (url.pathname === "/codes" && url.searchParams.get("game") === "nap") return json(200, { codes: PUBLIC_CODES, game: "nap" });
  if (url.pathname.startsWith("/event/nap_gacha_record/api/zzz/")) {
    if (isExpired) return json(200, expired);
    if (cookie.includes("ltoken_v2=private")) return json(200, notPublic);
    return json(200, ok(signalStat(url.pathname.slice("/event/nap_gacha_record/api/zzz/".length), url.searchParams)));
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

  // HoYoWiki 沒帶 x-rpc-wiki_app 時真的會回原神的資料 這裡回一頁沒有畫廊的
  if (url.pathname === "/hoyowiki/zzz/wapi/entry_page") {
    const agent = AGENTS.find((item) => String(item.id) === url.searchParams.get("entry_page_id"));
    if (req.headers["x-rpc-wiki_app"] !== "zzz" || !agent) return json(200, ok({ page: { id: "0", name: "奇怪的炸肉排三明治", modules: [] } }));
    return json(200, ok(wikiPageOf(agent)));
  }
  // 百科的官方立繪 真的是透明底的全身圖 CDN 縮成 900x1420
  if (url.pathname.startsWith("/event-ugc-hoyowiki/mock/")) {
    const key = url.pathname.slice("/event-ugc-hoyowiki/mock/".length).replace(/\.\w+$/, "");
    const [id, variant] = key.split("-");
    const name = AGENTS.find((agent) => String(agent.id) === id)?.name ?? "?";
    return image(variant === "skin" ? `${name} ${SKIN_OF[id]}` : `${name} 全身`, { width: 900, height: 1420 });
  }

  // 圖片 CDN act-webstatic.hoyoverse.com 遊戲頭像會被裁成圓形 每個 UID 的字與顏色不同
  if (url.pathname.startsWith("/darkmatter/nap/mock/")) {
    const [kind, file = ""] = url.pathname.slice("/darkmatter/nap/mock/".length).split("/");
    const key = file.replace(/\.png$/, "");
    const name = AGENTS.find((agent) => String(agent.id) === key.split("-")[0])?.name ?? "?";
    if (kind === "head") return image(`繩${key.slice(-2)}`, { width: 128, height: 128 });
    if (kind === "square") return image(name, { width: 160, height: 200 });
    if (kind === "vertical") return image(name, { width: 684, height: 356 });
    if (kind === "weapon") return image(`音擎${key.slice(-2)}`, { width: 128, height: 128 });
    if (kind === "disc") return image(Array.from(decodeURIComponent(key))[0], { width: 88, height: 88, round: true });
    if (kind === "reward") return image(`獎${key}`, { width: 80, height: 80 });
    if (kind === "srank") return image(Array.from(decodeURIComponent(key))[0], { width: 128, height: 128 });
    return image(kind, { width: 96, height: 96 });
  }

  return false;
}
