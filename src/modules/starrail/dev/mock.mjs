// 遊戲的小圖示是內建的靜態檔 不經過這裡
// 特殊的 cookie 與兌換碼見 docs/development.md
const signedUids = new Set();
/** 每個 UID 兌換過的碼與上次兌換的時間 模擬已兌換與 5 秒冷卻 */
const redeemed = new Map();
const lastRedeemAt = new Map();
const SMALL_UID = "800000002";
/**
 * UID 跟著 ltuid_v2 變 不同的人連到不同的遊戲帳號
 * 同一個 ltuid_v2 同一個 UID 用來測已被別人連結
 */
const mainUidOf = (cookie) => {
  const ltuid = /ltuid_v2=(\d+)/.exec(cookie)?.[1];
  return ltuid ? `9${ltuid.padStart(8, "0").slice(-8)}` : "900000001";
};

const ok = (data) => ({ retcode: 0, message: "OK", data });
const expired = { retcode: -100, message: "Please login", data: null };
/** 正式環境的開拓月曆只有 lt 開頭的鍵時回這個 genshin.py issue 151 */
const ledgerLogin = { retcode: -100, message: "请先登录" };
const hasCookieKey = (cookie, key) => new RegExp(`(?:^|;)\\s*${key}=[^;\\s]`).test(cookie);
const notPublic = { retcode: 10102, message: "Data is not public for the user", data: null };

const IMG = "https://act-webstatic.hoyoverse.com/darkmatter/hkrpg/mock";

// 欄位依 genshin.py 的 StarRailDetailCharacter 用繁中譯名
// 每個角色的光錐與遺器不同 截圖看得出有沒有對應正確
const CHARACTERS = [
  { id: 1102, name: "希兒", element: "quantum", base_type: 2, rarity: 5, level: 80, rank: 2, cone: [23001, "於夜色中", 5], sets: ["繁星璀璨的天才", "繁星競技場"] },
  { id: 1213, name: "丹恆・飲月", element: "imaginary", base_type: 1, rarity: 5, level: 80, rank: 0, cone: [23015, "比陽光更明亮的", 5], sets: ["荒漠的廢土客", "奔狼的都藍王朝"] },
  { id: 1005, name: "卡芙卡", element: "lightning", base_type: 5, rarity: 5, level: 80, rank: 1, cone: [23006, "只需等待", 5], sets: ["激奏雷電的樂隊", "停轉的薩爾索圖"] },
  { id: 1101, name: "布洛妮婭", element: "wind", base_type: 4, rarity: 5, level: 70, rank: 0, cone: [23003, "但戰鬥還未結束", 5], sets: ["晨昏交界的翔鷹", "不老者的仙舟"] },
  { id: 1402, name: "阿格萊雅", element: "lightning", base_type: 8, rarity: 5, level: 80, rank: 0, cone: [23036, "將光陰織成黃金", 5], sets: ["英豪的詩篇", "格拉默的鐵騎"] },
  { id: 1001, name: "三月七", element: "ice", base_type: 6, rarity: 4, level: 80, rank: 6, cone: [21000, "我們是地火", 4], sets: ["戍衛風雪的鐵衛", "筑城者的貝洛伯格"] },
  { id: 1002, name: "丹恆", element: "wind", base_type: 2, rarity: 4, level: 60, rank: 3, cone: [21010, "論劍", 4], sets: ["晨昏交界的翔鷹", "太空封印站"] },
  { id: 1105, name: "娜塔莎", element: "physical", base_type: 7, rarity: 4, level: 50, rank: 5, cone: null, sets: ["雲無留跡的過客", "生命的翁瓦克"] },
  { id: 1009, name: "艾絲妲", element: "fire", base_type: 4, rarity: 4, level: 70, rank: 4, cone: [21005, "記憶中的模樣", 4], sets: ["熔岩鍛鑄的火匠", "盜賊公國塔利亞"] },
];
const NAME_OF = new Map(CHARACTERS.map((c) => [String(c.id), c.name]));
const CONE_OF = new Map(CHARACTERS.filter((c) => c.cone).map((c) => [String(c.cone[0]), c.cone[1]]));
/** 亞服的小號 只有兩個低等級角色 */
const SMALL_ROSTER = [
  { ...CHARACTERS[5], level: 12, rank: 0 },
  { ...CHARACTERS[6], level: 8, rank: 0 },
];

// property_type 的編號跟 lib/game-icons.ts 的對照表一樣
const PROPERTY_NAMES = {
  1: "生命值", 2: "攻擊力", 3: "防禦力", 4: "速度", 5: "暴擊率", 6: "暴擊傷害", 9: "能量恢復效率", 10: "效果命中",
  12: "物理屬性傷害提高", 14: "火屬性傷害提高", 16: "冰屬性傷害提高", 18: "雷屬性傷害提高", 20: "風屬性傷害提高", 22: "量子屬性傷害提高", 24: "虛數屬性傷害提高",
  27: "生命值", 29: "攻擊力", 31: "防禦力", 32: "生命值", 33: "攻擊力", 51: "速度", 52: "暴擊率", 53: "暴擊傷害", 59: "擊破特攻",
};
/** 位面球的主屬性是角色屬性的傷害提高 */
const ELEMENT_DAMAGE = { physical: 12, fire: 14, ice: 16, lightning: 18, wind: 20, quantum: 22, imaginary: 24 };
const property_info = Object.fromEntries(
  Object.entries(PROPERTY_NAMES).map(([type, name]) => [type, { property_type: Number(type), name, icon: `${IMG}/property/${type}.png`, property_name_relic: name, property_name_filter: name }]),
);

const RELIC_SLOTS = [
  { pos: 1, part: "頭部", main: [27, "705"] },
  { pos: 2, part: "手部", main: [29, "352"] },
  { pos: 3, part: "軀幹", main: [53, "64.8%"] },
  { pos: 4, part: "腳部", main: [51, "25"] },
  { pos: 5, part: "位面球", main: [null, "38.8%"] },
  { pos: 6, part: "連結繩", main: [33, "43.2%"] },
];
const EIDOLON_NAMES = ["初始的輝光", "第二道星芒", "第三種可能", "第四次相遇", "第五個約定", "第六重天穹"];
/**
 * 六個位置的四條副詞條各強化幾次 +15 共 5 次 最後一件全加在同一條
 * 等級低於 80 的角色腳部是 +12 只用掉前 4 次
 */
const UPGRADES = [
  [2, 1, 0, 2],
  [0, 3, 1, 1],
  [1, 0, 0, 4],
  [3, 1, 1, 0],
  [0, 2, 2, 1],
  [5, 0, 0, 0],
];

function detail({ id, name, element, base_type, rarity, level, rank, cone, sets }) {
  const relic = ({ pos, part, main }, i) => {
    const relicLevel = pos === 4 && level < 80 ? 12 : 15;
    // 每 3 級強化一次 times 推定含初始那一次 所以加 1
    // 依據見 lib/characters.ts 的 relicUpgrades
    let left = Math.floor(relicLevel / 3);
    const times = UPGRADES[i].map((n) => {
      const used = Math.min(n, left);
      left -= used;
      return 1 + used;
    });
    return {
      id: id * 10 + pos,
      pos,
      rarity: 5,
      level: relicLevel,
      name: `${sets[pos <= 4 ? 0 : 1]}的${part}`,
      desc: "",
      icon: `${IMG}/relic/${id}-${pos}.png`,
      main_property: { property_type: main[0] ?? ELEMENT_DAMAGE[element], value: main[1], times: 0 },
      properties: [
        { property_type: 52, value: `${(2.6 + i * 0.6).toFixed(1)}%`, times: times[0] },
        { property_type: 53, value: `${(5.2 + i * 1.3).toFixed(1)}%`, times: times[1] },
        { property_type: 51, value: String(2 + (i % 3)), times: times[2] },
        { property_type: 33, value: `${(3.9 + i).toFixed(1)}%`, times: times[3] },
      ],
    };
  };
  const relics = RELIC_SLOTS.map(relic);
  return {
    id,
    name,
    element,
    rarity,
    level,
    rank,
    icon: `${IMG}/avatar/${id}.png`,
    image: `${IMG}/stage/${id}.png`,
    base_type,
    figure_path: `${IMG}/figure/${id}.png`,
    element_id: 0,
    equip: cone ? { id: cone[0], level, rank: 1 + (id % 5), name: cone[1], desc: "", icon: `${IMG}/equip/${cone[0]}.png`, rarity: cone[2] } : null,
    relics: relics.slice(0, 4),
    ornaments: relics.slice(4),
    ranks: EIDOLON_NAMES.map((rankName, i) => ({ id: id * 100 + i + 1, pos: i + 1, name: rankName, icon: `${IMG}/rank/${i + 1}.png`, desc: "", is_unlocked: i < rank })),
    properties: [
      { property_type: 1, base: "1047", add: "+1209", final: "2256" },
      { property_type: 2, base: "640", add: "+1530", final: "2170" },
      { property_type: 3, base: "363", add: "+299", final: "662" },
      { property_type: 4, base: "115", add: "+25", final: "140" },
      { property_type: 5, base: "5.0%", add: "+62.4%", final: "67.4%" },
      { property_type: 6, base: "50.0%", add: "+98.6%", final: "148.6%" },
      { property_type: 9, base: "100.0%", add: "+0.0%", final: "100.0%" },
    ],
    skills: [
      ["普攻", 6, true],
      ["戰技", 10, true],
      ["終結技", 10, true],
      ["天賦", 10, true],
    ]
      .map(([remake, skillLevel, activated], i) => ({
        point_id: `${id}00${i}`,
        point_type: 2,
        item_url: `${IMG}/skill/${i}.png`,
        level: skillLevel,
        is_activated: activated,
        is_rank_work: false,
        pre_point: "0",
        anchor: `Point0${i + 1}`,
        remake,
        skill_stages: [{ name: `${name}的${remake}`, desc: "", level: skillLevel, remake, item_url: `${IMG}/skill/${i}.png`, is_activated: activated, is_rank_work: false }],
      }))
      .concat(
        ["額外能力・壹", "額外能力・貳", "額外能力・參"].map((trace, i) => ({
          point_id: `${id}10${i}`,
          point_type: 3,
          item_url: `${IMG}/skill/major${i}.png`,
          level: 1,
          is_activated: level >= 60 + i * 10,
          is_rank_work: false,
          pre_point: "0",
          anchor: `Point0${i + 6}`,
          remake: "",
          skill_stages: [{ name: trace, desc: "", level: 1, remake: "", item_url: `${IMG}/skill/major${i}.png`, is_activated: level >= 60 + i * 10, is_rank_work: false }],
        })),
        Array.from({ length: 10 }, (_, i) => ({
          point_id: `${id}20${i}`,
          point_type: 1,
          item_url: `${IMG}/skill/bonus.png`,
          level: 1,
          is_activated: i < Math.floor(level / 8),
          is_rank_work: false,
          pre_point: "0",
          anchor: `Point${i + 9}`,
          remake: "",
          skill_stages: [{ name: "屬性加成", desc: "", level: 1, remake: "", item_url: `${IMG}/skill/bonus.png`, is_activated: i < Math.floor(level / 8), is_rank_work: false }],
        })),
      ),
    servant_detail: { servant_id: "0", servant_name: "", servant_icon: "", servant_properties: [], servant_skills: [] },
  };
}

/**
 * 依 genshin.py 的 StarRailUserStats 只用 cur_head_icon_url
 * 頭像每個 UID 不同 看得出有沒有對應到帳號
 */
function profile(uid) {
  const roster = uid === SMALL_UID ? SMALL_ROSTER : CHARACTERS;
  return {
    stats: { active_days: uid === SMALL_UID ? 3 : 412, avatar_num: roster.length, achievement_num: 320, chest_num: 1880, abyss_process: "已通關混沌回憶", field_ext_map: {}, dream_paster_num: 12 },
    avatar_list: roster.map((c) => ({ id: c.id, level: c.level, name: c.name, element: c.element, icon: `${IMG}/avatar/${c.id}.png`, rarity: c.rarity, rank: c.rank, is_chosen: false })),
    cur_head_icon_url: `${IMG}/head/${uid}.png`,
    phone_background_image_url: `${IMG}/background/${uid}.png`,
  };
}

/**
 * 活動日曆依 genshin.py 的 HSREventCalendar 時間跟著現在算
 * 混沌回憶一天半後結束沒拿滿 傍晚的排程會發終局提醒
 */
function actCalendar(uid) {
  const now = Date.now();
  const sec = (ms) => String(Math.floor(ms / 1000));
  const time = (startDays, endDays) => ({ start_ts: sec(now + startDays * 86_400_000), end_ts: sec(now + endDays * 86_400_000), start_time: "", end_time: "", now: sec(now) });
  const small = uid === SMALL_UID;
  const challenge = (group_id, challenge_type, name_mi18n, status, current, total, [start, end]) => ({
    group_id, name_mi18n, challenge_type, status, current_progress: current, total_progress: total, show_text: `${current}/${total}`, time_info: time(start, end), reward_list: [], special_reward: null,
  });
  const act = (id, act_type, name, act_status, current, total, timeInfo) => ({
    id, version: "3.7", name, act_type, act_status, current_progress: current, total_progress: total, time_info: timeInfo, reward_list: [], special_reward: null, panel_desc: "", all_finished: false, show_text: "", act_time_type: "ActTimeTypeDefault", is_after_version: false,
  });
  const avatar = (id) => {
    const c = CHARACTERS.find((x) => x.id === id);
    return { item_id: String(id), item_name: c.name, icon_url: `${IMG}/avatar/${id}.png`, rarity: String(c.rarity), avatar_base_type: String(c.base_type), damage_type: "1", is_forward: c.rarity === 5, wiki_url: "", item_avatar_icon_path: `${IMG}/figure/${id}.png` };
  };
  const cone = (id) => {
    const c = CHARACTERS.find((x) => x.cone?.[0] === id);
    return { item_id: String(id), item_name: c.cone[1], item_url: `${IMG}/equip/${id}.png`, rarity: String(c.cone[2]), avatar_base_type: String(c.base_type), is_forward: c.cone[2] === 5, wiki_url: "" };
  };
  const pool = (id, name, type, avatars, equips, endDays = 11.4) => ({ id, name, type, avatar_list: avatars, equip_list: equips, is_after_version: false, time_info: time(-9, endDays), version: "3.7" });
  return {
    cur_game_version: "3.7",
    now: sec(now),
    challenge_list: [
      challenge(1013, "ChallengeTypeChasm", "永恆的信條", "challengeStatusInProgress", small ? 0 : 24, 36, [-40.5, 1.5]),
      challenge(2008, "ChallengeTypeStory", "飛光競逐", "challengeStatusInProgress", small ? 0 : 8, 12, [-28.5, 13.5]),
      challenge(3005, "ChallengeTypeBoss", "毀滅之境", "challengeStatusFinish", 12, 12, [-14.5, 27.5]),
      challenge(4002, "ChallengeTypePeak", "異相仲裁", "challengeStatusInProgress", 1, 3, [-8.5, 5.5]),
      challenge(1014, "ChallengeTypeChasm", "下一期的混沌回憶", "challengeStatusUnopened", 0, 36, [1.5, 43.5]),
    ],
    act_list: [
      act(31001, "ActivityTypeDouble", "花藏繁生", "DoubleRewardActStatusProgress", 1, 3, time(-5, 2.2)),
      act(31002, "ActivityTypeSign", "星海巡航\\n登入獎勵", "SignStatusUnSignedToday", 3, 7, time(-3, 4.2)),
      act(31003, "ActivityTypeOther", "以太戰線：限時挑戰", "OtherActStatusUnFinish", 2, 10, time(-6, 9.2)),
      act(31004, "ActivityTypeOther", "常駐的模擬宇宙", "OtherActStatusUnFinish", 0, 0, { start_ts: "0", end_ts: "0", start_time: "", end_time: "", now: sec(now) }),
      act(31005, "ActivityTypeOther", "下個版本的活動", "OtherActStatusUnopened", 0, 10, time(5, 20)),
    ],
    // 照 4.7 版 新角色自己一個池到版本結束 三個復刻五星同一個池 上半就結束
    avatar_card_pool_list: [
      pool("4001", "蝶立鋒鍔", "CardPoolRole", [avatar(1102), avatar(1213), avatar(1101), avatar(1001), avatar(1002), avatar(1105)], []),
      pool("4002", "天殛之鎗", "CardPoolRole", [avatar(1402), avatar(1001), avatar(1002), avatar(1105)], [], 32.4),
    ],
    equip_card_pool_list: [
      pool("5001", "流光定影", "CardPoolEquipment", [], [cone(23001), cone(23015), cone(23003), cone(21000), cone(21010), cone(21005)]),
      pool("5002", "光陰織金", "CardPoolEquipment", [], [cone(23036), cone(21000), cone(21010), cone(21005)], 32.4),
    ],
  };
}

/**
 * 開拓月曆 data_month 是查詢的月份 optional_month 給最近三個月
 * 數字依月份變化 看得出有沒有切換月份
 */
function ledger(month) {
  const m = Number(month) || 202610;
  const prev = (n) => (n % 100 === 1 ? n - 89 : n - 1);
  const seed = m % 100;
  const sources = [
    ["daily_reward", "每日獎勵", 1800],
    ["event_reward", "活動獎勵", 1500 + seed * 40],
    ["space_reward", "模擬宇宙", 900],
    ["abyss_reward", "混沌回憶與末日幻影", 1200],
    ["mission_reward", "冒險任務", 400 + seed * 10],
    ["mail_reward", "郵件獎勵", 600],
    ["other", "其他", 250],
  ];
  const total = sources.reduce((sum, [, , num]) => sum + num, 0);
  return {
    uid: 900000001,
    region: "prod_official_cht",
    nickname: "開拓者",
    data_month: m,
    optional_month: [prev(prev(m)), prev(m), m],
    month_data: {
      current_hcoin: total,
      current_rails_pass: 8 + (seed % 5),
      last_hcoin: total + 900,
      last_rails_pass: 10,
      hcoin_rate: Math.round((total / (total + 900) - 1) * 100),
      rails_rate: Math.round(((8 + (seed % 5)) / 10 - 1) * 100),
      group_by: sources.map(([action, action_name, num]) => ({ action, action_name, num, percent: Math.round((num / total) * 100) })),
    },
    day_data: { current_hcoin: 120, current_rails_pass: 0, last_hcoin: 60, last_rails_pass: 1 },
  };
}

const partial = (date) => ({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: 4, minute: 0 });
/** 虛構敘事與末日幻影每一隊的增益 名稱與說明照遊戲的寫法自己編 */
const ENDGAME_BUFFS = [
  { id: 1, name_mi18n: "光速飛馳", desc_mi18n: "我方角色施放終結技後，下一次攻擊造成的傷害提高 30%" },
  { id: 2, name_mi18n: "群星共鳴", desc_mi18n: "每擊破一個敵人的弱點，我方全體行動提前 10%" },
  { id: 3, name_mi18n: "餘燼燎原", desc_mi18n: "敵人陷入灼燒時，受到的持續傷害提高 25%" },
];
const ENDGAME_NAMES = { challenge: ["星海中的回聲", "長夜的守望"], challenge_story: ["飛光競逐", "夢境迷宮的寓言"], challenge_boss: ["毀滅之境", "天外的審判"] };
const TEAMS = [
  [1102, 1005, 1001, 1105],
  [1213, 1101, 1009, 1002],
  [1402, 1005, 1101, 1001],
];

/** 終局戰績與異相仲裁的上場角色 用角色清單裡的角色 */
const member = (id) => {
  const c = CHARACTERS.find((x) => x.id === id);
  return { id, level: c.level, icon: `${IMG}/avatar/${id}.png`, rarity: c.rarity, element: c.element[0].toUpperCase() + c.element.slice(1), rank: c.rank };
};

/**
 * 異相仲裁 照 genshin.py 的 AnomalyArbitration 一次回最近三期 新的在前
 * 本期打完了 王棋是高難度 上期騎士少一顆星 上上期沒打 騎士的紀錄順序跟 mob_infos 不同
 */
function peakRecords() {
  const KNIGHTS = ["銀鬃鐵衛", "虛卒・掠奪者", "裂界造物・恆星"];
  return [0, 1, 2].map((index) => {
    const start = new Date(Date.now() - (14 + 42 * index) * 86_400_000);
    const end = new Date(start.getTime() + 42 * 86_400_000);
    const played = index < 2;
    const groupId = 4003 - index;
    const knights = KNIGHTS.map((name, i) => ({ id: groupId * 10 + i + 1, name }));
    const at = (days) => partial(new Date(start.getTime() + days * 86_400_000));
    return {
      group: {
        group_id: groupId,
        begin_time: partial(start),
        end_time: partial(end),
        status: index === 0 ? "challengeStatusInProgress" : "challengeStatusFinished",
        name_mi18n: ["王棋與三騎士", "灰燼中的棋局", "群星的審判"][index],
        game_version: ["3.7", "3.6", "3.5"][index],
        theme_pic_path: `${IMG}/peak/theme-${groupId}.png`,
      },
      boss_info: { maze_id: groupId * 10, name_mi18n: ["帕姆王", "毀滅者幻影", "星核獵手"][index], hard_mode_name_mi18n: "絕境", icon: `${IMG}/peak/boss-${groupId}.png` },
      mob_infos: knights.map((k) => ({ maze_id: k.id, name: "騎士關卡", monster_name: k.name, monster_icon: `${IMG}/peak/monster-${k.id}.png` })),
      has_challenge_record: played,
      battle_num: played ? 5 + index * 2 : 0,
      boss_record: played
        ? {
            maze_id: groupId * 10,
            has_challenge_record: true,
            challenge_time: at(3),
            avatars: TEAMS[0].map(member),
            buff: { id: 1, name_mi18n: "王的敕令", desc_mi18n: "首領的弱點擊破效率提高 20%，每回合開始時恢復 5% 生命值", icon: `${IMG}/peak/buff-1.png` },
            hard_mode: index === 0,
            round_num: index === 0 ? 12 : 18,
            star_num: 3,
            finish_color_medal: index === 0,
            challenge_peak_rank_icon_type: index === 0 ? "ChallengePeakRankIconTypeGold" : "ChallengePeakRankIconTypeSilver",
            challenge_peak_rank_icon: `${IMG}/peak/medal-${index === 0 ? "gold" : "silver"}.png`,
            record_unique_key: `peak-${groupId}`,
          }
        : null,
      mob_records: played
        ? knights
            .map((k, i) => ({ maze_id: k.id, has_challenge_record: true, challenge_time: at(1 + i), avatars: TEAMS[(i + 1) % TEAMS.length].map(member), round_num: [3, 6, 4][i], star_num: index === 1 && i === 1 ? 2 : 3, is_fast: i === 2 }))
            .reverse()
        : [],
      boss_stars: played ? 3 : 0,
      mob_stars: played ? (index === 1 ? 8 : 9) : 0,
    };
  });
}

/** 終局戰績 本期有 3 層紀錄 上期少一層 */
function endgame(kind, scheduleType) {
  const previous = scheduleType === "2";
  const start = new Date(Date.UTC(2026, 9, previous ? 6 - 42 : 6));
  const end = new Date(start.getTime() + 41 * 86_400_000);
  const floorCount = previous ? 2 : 3;
  const floors = Array.from({ length: floorCount }, (_, i) => {
    const level = kind === "challenge" ? 12 - i : 4 - i;
    const stars = i === 0 && !previous ? 2 : 3;
    const name = `${kind === "challenge" ? "混沌回憶" : kind === "challenge_story" ? "虛構敘事" : "末日幻影"} ${level}`;
    const node = (team, n) => ({
      challenge_time: kind === "challenge_boss" ? null : partial(new Date(start.getTime() + (i + 2) * 86_400_000)),
      avatars: TEAMS[(team + i) % TEAMS.length].map(member),
      ...(kind === "challenge" ? {} : { score: kind === "challenge_story" ? 18000 + n * 1500 - i * 2000 : 2400 - n * 150 - i * 300 }),
      ...(kind === "challenge_boss" ? { boss_defeated: stars === 3 || n === 0 } : {}),
      ...(kind === "challenge" ? {} : { buff: { ...ENDGAME_BUFFS[n], icon: `${IMG}/buff/${ENDGAME_BUFFS[n].id}.png` } }),
    });
    return {
      name,
      star_num: stars,
      maze_id: 1000 + level,
      is_fast: i > 0,
      ...(kind === "challenge" ? { round_num: 5 + i * 2, is_chaos: true } : { round_num: 0 }),
      ...(kind === "challenge_boss" ? { last_update_time: partial(end) } : {}),
      node_1: node(0, 0),
      node_2: node(1, 1),
      node_3: node(2, 2),
    };
  });
  const starNum = floors.reduce((sum, f) => sum + f.star_num, 0) + (kind === "challenge" ? (previous ? 27 : 24) : previous ? 6 : 3);
  const group = {
    schedule_id: previous ? 1011 : 1012,
    name_mi18n: ENDGAME_NAMES[kind][previous ? 1 : 0],
    status: previous ? "Finished" : "Running",
    begin_time: partial(start),
    end_time: partial(end),
    ...(kind === "challenge_boss"
      ? {
          upper_boss: { id: 1, name_mi18n: "上半首領", icon: `${IMG}/boss/1.png` },
          lower_boss: { id: 2, name_mi18n: "下半首領", icon: `${IMG}/boss/2.png` },
          tierce_boss: { id: 3, name_mi18n: "星啟首領", icon: `${IMG}/boss/3.png` },
        }
      : {}),
  };
  return {
    ...(kind === "challenge" ? { schedule_id: group.schedule_id, begin_time: group.begin_time, end_time: group.end_time } : {}),
    star_num: starNum,
    extra_star_num: 0,
    max_floor: floors[0].name,
    max_floor_id: floors[0].maze_id,
    battle_num: floorCount * 2 + 3,
    has_data: true,
    all_floor_detail: floors,
    groups: [group],
  };
}

/**
 * 社群的兌換碼清單 照 hoyo-codes 的格式
 * GIFT 開頭的成功 STARRAILGIFT 第二次已兌換 OMEGA 無效
 */
const PUBLIC_CODES = [
  { id: 905, code: "GIFTAUTO2026", status: "OK", game: "hkrpg", rewards: "60 stellar jade" },
  { id: 904, code: "GIFTLIVESTREAM", status: "OK", game: "hkrpg", rewards: "100 stellar jade and 50,000 credits" },
  { id: 581, code: "OMEGA", status: "OK", game: "hkrpg", rewards: "60 stellar jade and one fuel" },
  { id: 300, code: "EXPIREDCODE1", status: "OK", game: "hkrpg", rewards: "" },
  { id: 13, code: "STARRAILGIFT", status: "OK", game: "hkrpg", rewards: "50 stellar jade, 10k credits, two traveler's guides, and five bottled soda" },
];

/**
 * GIFT STARRAILGIFT 成功 USED 已兌換 EXPIRED 過期 LEVEL 等級不足
 * RISK 要求驗證 其他無效 同 UID 第二次已兌換 5 秒內太頻繁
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

/** 真實帳號回的欄位 sg-act-public-api 的 five_star_list 沒有時間 也沒有三星四星 */
const warpItem = (name, type) => ({ item_id: 1000 + name.length, name, icon: `${IMG}/warp/${encodeURIComponent(name)}.png`, item_type: type, rarity: 5, big_icon: `${IMG}/figure/1102.png` });
const warpStar = (id, name, count, isUp, type = "角色") => ({ item: warpItem(name, type), is_up: isUp, got_item: true, gacha_count: count, uuid: `mock-${id}`, id });
/** 已墊的那一列沒有 item */
const warpPity = (count) => ({ is_up: false, got_item: false, gacha_count: count, uuid: "", id: 0 });
const WARP_LISTS = {
  // 常駐全部 is_up 都是 false 跟真實帳號一樣 網站不能標歪
  GachaType_AvatarUp: [warpPity(23), warpStar(9, "真珠", 77, true), warpStar(8, "瓦爾特", 76, false), warpStar(7, "知更鳥•晴歌", 78, true), warpStar(6, "希兒", 88, true), warpStar(5, "姬子", 72, false), warpStar(4, "卡芙卡", 12, true)],
  GachaType_EquipmentUp: [warpPity(18), warpStar(3, "於夜色中", 66, true, "光錐"), warpStar(2, "但戰鬥還未結束", 70, false, "光錐")],
  GachaType_Standard: [warpPity(8), warpStar(1, "瓦爾特", 81, false)],
  GachaType_Newbie: [warpStar(10, "布洛妮婭", 42, false)],
};
const WARP_PAGE_SIZE = 4;
const WARP_VERSION = 41;
const BADGE_COOKIES = ["e_hkrpg_token=mock-badge; Path=/; Domain=.hoyolab.com; Max-Age=172800; HttpOnly; Secure", "e_lrsag=mock-risk; Path=/", "SERVERID=mock-server; Path=/", "SERVERCORSID=mock-cors; Path=/; SameSite=None", "acw_tc=mock-acw; Path=/; HttpOnly", "cdn_sec_tc=mock-cdn; Path=/"];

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

/** 新的在前 max_id 是這一頁開始的位置 真的怎麼算看不出來 回應的形狀一樣就好 */
function warpPage(gachaType, maxId) {
  const list = WARP_LISTS[gachaType] ?? [];
  const start = Number(maxId ?? 0);
  const end = start + WARP_PAGE_SIZE;
  const has_more = end < list.length;
  return { version_id: WARP_VERSION, next_max_id: has_more ? String(end) : "", has_more, list: list.slice(start, end) };
}

export function handle({ req, url, body, json, text, image }) {
  const cookie = req.headers.cookie ?? "";
  const isExpired = cookie.includes("ltoken_v2=expired");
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
  if (url.pathname === "/account/binding/api/getUserGameRolesByCookie") {
    // 各遊戲共用這個介面 絕區零的交給它自己的假服務
    if (url.searchParams.get("game_biz") !== "hkrpg_global") return false;
    if (isExpired) return json(200, expired);
    const main = { game_biz: "hkrpg_global", region: "prod_official_cht", game_uid: mainUidOf(cookie), nickname: "開拓者", level: 70, region_name: "TW, HK, MO" };
    const small = { game_biz: "hkrpg_global", region: "prod_official_asia", game_uid: SMALL_UID, nickname: "小號", level: 4, region_name: "Asia" };
    return json(200, ok({ list: /ltuid_v2=2/.test(cookie) ? [main, small] : [main] }));
  }
  if (url.pathname === "/game_record/hkrpg/api/note") {
    if (isExpired) return json(200, expired);
    const expedition = (name, ids, remaining) => ({ avatars: ids.map((id) => `${IMG}/avatar/${id}.png`), status: remaining > 0 ? "Ongoing" : "Finished", remaining_time: remaining, name, item_url: `${IMG}/item/${name.length}.png` });
    if (url.searchParams.get("role_id") === SMALL_UID) {
      return json(200, ok({ current_stamina: 60, max_stamina: 240, stamina_recover_time: 64_800, current_reserve_stamina: 0, accepted_epedition_num: 1, total_expedition_num: 4, expeditions: [expedition("看不見的手", [1001, 1002], 3_600)], current_train_score: 100, max_train_score: 500, current_rogue_score: 0, max_rogue_score: 14000, weekly_cocoon_cnt: 3, weekly_cocoon_limit: 3 }));
    }
    return json(
      200,
      ok({
        current_stamina: 231, max_stamina: 300, stamina_recover_time: 22080, current_reserve_stamina: 1200, accepted_epedition_num: 4, total_expedition_num: 4,
        expeditions: [expedition("看不見的手", [1001, 1002], 15_120), expedition("陽光下的迷宮", [1105, 1009], 0), expedition("蘇樂達熱砂海選會場", [1101, 1005], 2_700), expedition("經驗教材", [1213, 1102], 41_400)],
        current_train_score: 300, max_train_score: 500, current_rogue_score: 8000, max_rogue_score: 14000, weekly_cocoon_cnt: 2, weekly_cocoon_limit: 3,
      }),
    );
  }
  if (url.pathname === "/game_record/hkrpg/api/index") {
    if (isExpired) return json(200, expired);
    return json(200, ok(profile(url.searchParams.get("role_id") ?? "")));
  }
  if (url.pathname === "/game_record/hkrpg/api/get_act_calender") {
    if (isExpired) return json(200, expired);
    return json(200, ok(actCalendar(url.searchParams.get("role_id") ?? "")));
  }
  if (url.pathname === "/game_record/hkrpg/api/avatar/info") {
    if (isExpired) return json(200, expired);
    if (cookie.includes("ltoken_v2=private")) return json(200, notPublic);
    const roster = url.searchParams.get("role_id") === SMALL_UID ? SMALL_ROSTER : CHARACTERS;
    return json(200, ok({ avatar_list: roster.map(detail), equip_wiki: {}, relic_wiki: {}, property_info, recommend_property: {}, relic_properties: [] }));
  }
  if (url.pathname === "/common/badge/v1/login/account" && req.method === "POST") {
    if (isExpired || !hasCookieKey(cookie, "cookie_token_v2") || cookie.includes("cookie_token_v2=expired")) return json(200, expired);
    return json(200, ok(null), { "Set-Cookie": BADGE_COOKIES });
  }
  if (url.pathname === "/event/rpg_gacha_record/five_star_list") {
    if (!hasCookieKey(cookie, "e_hkrpg_token")) return json(200, { retcode: -100, message: "请从游戏内打开参与活动", data: null });
    return json(200, ok(warpPage(url.searchParams.get("gacha_type"), url.searchParams.get("max_id"))));
  }
  if (url.pathname === "/event/srledger/month_info") {
    if (isExpired) return json(200, expired);
    // 網站沒貼 account_mid_v2 時會用 ltmid_v2 補上 cookie_token_v2 補不出來
    if (!hasCookieKey(cookie, "cookie_token_v2") || !hasCookieKey(cookie, "account_mid_v2")) return json(200, ledgerLogin);
    return json(200, ok(ledger(url.searchParams.get("month"))));
  }
  if (url.pathname === "/game_record/hkrpg/api/challenge_peak") {
    if (isExpired) return json(200, expired);
    const roleId = url.searchParams.get("role_id");
    const role = { server: "prod_official_cht", nickname: "開拓者", level: 70, role_id: roleId };
    if (roleId === SMALL_UID) return json(200, ok({ challenge_peak_records: [], has_more_boss_record: false, challenge_peak_best_record_brief: null, role }));
    const best = { total_battle_num: 12, mob_stars: 9, boss_stars: 3, challenge_peak_rank_icon_type: "ChallengePeakRankIconTypeGold", challenge_peak_rank_icon: `${IMG}/peak/medal-gold.png` };
    return json(200, ok({ challenge_peak_records: peakRecords(), has_more_boss_record: false, challenge_peak_best_record_brief: best, role }));
  }
  const endgameKind = /^\/game_record\/hkrpg\/api\/(challenge|challenge_story|challenge_boss)$/.exec(url.pathname)?.[1];
  if (endgameKind) {
    if (isExpired) return json(200, expired);
    if (url.searchParams.get("role_id") === SMALL_UID) return json(200, ok({ has_data: false, star_num: 0, max_floor: "", battle_num: 0, all_floor_detail: [], groups: [] }));
    return json(200, ok(endgame(endgameKind, url.searchParams.get("schedule_type") ?? "1")));
  }
  if (url.pathname === "/common/apicdkey/api/webExchangeCdkeyRisk" && req.method === "POST") return json(200, redeem(JSON.parse(body || "{}"), isExpired));
  // hoyo-codes.seria.moe
  if (url.pathname === "/codes" && url.searchParams.get("game") === "hkrpg") return json(200, { codes: PUBLIC_CODES, game: "hkrpg" });
  if (url.pathname === "/event/luna/os/info") {
    if (isExpired) return json(200, expired);
    const uid = /ltuid_v2=(\d+)/.exec(cookie)?.[1] ?? "?";
    return json(200, ok({ total_sign_day: signedUids.has(uid) ? 8 : 7, is_sign: signedUids.has(uid) }));
  }
  if (url.pathname === "/event/luna/os/sign") {
    if (isExpired) return json(200, expired);
    const uid = /ltuid_v2=(\d+)/.exec(cookie)?.[1] ?? "?";
    if (signedUids.has(uid)) return json(200, { retcode: -5003, message: "Traveler, you've already checked in today~", data: null });
    signedUids.add(uid);
    return json(200, ok({ code: "ok", gt_result: { risk_code: 0, gt: "", challenge: "", success: 0, is_risk: false } }));
  }

  // 圖片 CDN act-webstatic.hoyoverse.com
  if (url.pathname.startsWith("/darkmatter/hkrpg/mock/")) {
    const [kind, file = ""] = url.pathname.slice("/darkmatter/hkrpg/mock/".length).split("/");
    const key = file.replace(/\.png$/, "");
    if (kind === "avatar") return image(Array.from(NAME_OF.get(key) ?? "?")[0], { width: 128, height: 128 });
    if (kind === "warp") return image(Array.from(decodeURIComponent(key))[0], { width: 128, height: 128 });
    // 遊戲頭像會被裁成圓形 字放在正中間 每個 UID 的字與顏色不同
    if (kind === "head") return image(`像${key.slice(-2)}`, { width: 128, height: 128 });
    if (kind === "figure") return image(NAME_OF.get(key) ?? "?", { width: 512, height: 512 });
    // 角色詳情的立繪跟真的一樣是 750x1624 的直長圖
    if (kind === "stage") return image(NAME_OF.get(key) ?? "?", { width: 750, height: 1624 });
    if (kind === "equip") return image((CONE_OF.get(key) ?? "光錐").slice(0, 4), { width: 128, height: 160 });
    if (kind === "relic") {
      const [characterId, pos] = key.split("-");
      return image(`${Array.from(NAME_OF.get(characterId) ?? "?")[0]}${pos}`, { width: 88, height: 88 });
    }
    if (kind === "rank") return image(`魂${key}`, { width: 88, height: 88, round: true });
    if (kind === "peak") {
      if (key.startsWith("boss")) return image("王棋", { width: 512, height: 512 });
      if (key.startsWith("monster")) return image("騎", { width: 128, height: 128, round: true });
      if (key.startsWith("medal")) return image(key.endsWith("gold") ? "金" : "銀", { width: 128, height: 128, round: true });
      if (key.startsWith("theme")) return image("仲裁", { width: 256, height: 256 });
      return image("益", { width: 64, height: 64, round: true });
    }
    // 末日幻影的首領是大圖 增益是小圖示
    if (kind === "boss") return image(`首領${key}`, { width: 512, height: 512 });
    if (kind === "buff") return image(`益${key}`, { width: 64, height: 64, round: true });
    if (kind === "skill") return image(key.startsWith("major") ? "行" : key === "bonus" ? "+" : "技", { width: 64, height: 64, round: true });
    return image(kind, { width: 96, height: 96 });
  }

  return false;
}
