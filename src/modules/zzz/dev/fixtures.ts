import { vi } from "vitest";
import type { AgentDetail, AgentSummary } from "../lib/agents";
import type { GameRole, ZzzIndex, ZzzNote } from "../lib/responses";
import type { ZzzAccount } from "../data/schema";

// 絕區零的測試共用的假資料 只有測試可以 import

/** 連結只要這兩個鍵 斷言時看 v2_secret 有沒有出現在不該出現的地方 */
export const COOKIE = "ltoken_v2=v2_secret_token; ltuid_v2=42";

/** HoYoLAB 查到的角色 預設是台港澳服 50 級的繩匠 */
export const role = (overrides: Partial<GameRole> = {}): GameRole => ({ uid: "1700000001", nickname: "繩匠", region: "prod_gf_sg", regionName: null, level: 50, ...overrides });

export const ROLE = role();

/** HoYoLAB 讀得到時的結果 */
export const ok = <T>(data: T) => ({ ok: true as const, data });

/** 戰績首頁 每個欄位都讀得到 */
export const zzzIndex = (overrides: Partial<ZzzIndex> = {}): ZzzIndex => ({
  avatar: "https://cdn/zzz/head.png",
  activeDays: 120,
  agents: 18,
  bangboos: 9,
  achievements: 321,
  reputation: "繩網信譽 50",
  missing: [],
  ...overrides,
});

/**
 * 即時便箋 電量 182/240 到不了預設門檻 220
 * 刮刮樂還沒做 錄影帶店正在營業
 */
export const zzzNote = (overrides: Partial<ZzzNote> = {}): ZzzNote => ({
  battery: 182,
  batteryMax: 240,
  batteryRecoverSeconds: 20_880,
  engagement: 300,
  engagementMax: 400,
  scratchCard: "pending",
  videoStore: "open",
  bounty: { done: 2, total: 4, refreshSeconds: 172_800 },
  weekly: { points: 800, max: 1300, refreshSeconds: 259_200 },
  survey: { points: 3000, max: 8000 },
  unknown: [],
  missing: [],
  ...overrides,
});

export const agent = (overrides: Partial<AgentSummary> = {}): AgentSummary => ({
  id: 1191,
  name: "艾蓮",
  level: 60,
  rank: 1,
  rarity: "S",
  element: { name: "冰", icon: "/icons/zzz/element/ice.svg" },
  profession: { name: "強攻", icon: "/icons/zzz/specialty/attack.png" },
  image: "https://cdn/zzz/1191.png",
  ...overrides,
});

/** 代理人詳情 portrait 是戰績的胸像 wikiEntry 是 HoYoWiki 的代理人頁 */
export const agentDetail = (overrides: Partial<AgentDetail> = {}): AgentDetail => ({
  ...agent(),
  portrait: "https://act-webstatic.hoyoverse.com/game_record/zzzv2/role_vertical_painting/role_vertical_painting_1191.png",
  paintingColor: "#2E5FAE",
  stats: [{ name: "生命值", value: "9801" }],
  skills: [{ type: 0, label: "普通攻擊", level: 12 }],
  weapon: null,
  discs: [],
  sets: [],
  rating: null,
  wikiEntry: 312,
  skinName: null,
  ...overrides,
});

/** 頁面拿到的帳號 欄位跟 service 的 ZzzAccountView 一樣 不含 cookie */
type AccountView = Pick<ZzzAccount, "id" | "uid" | "nickname" | "region" | "level" | "cookieInvalid" | "batteryAlertThreshold" | "autoRedeem"> & { canAutoRedeem: boolean };

export const accountView = (overrides: Partial<AccountView> = {}): AccountView => ({
  id: 3,
  uid: "1700000003",
  nickname: "繩匠",
  region: "prod_gf_sg",
  level: 50,
  cookieInvalid: false,
  batteryAlertThreshold: null,
  autoRedeem: false,
  canAutoRedeem: false,
  ...overrides,
});

/**
 * lib/hoyolab 的替身 沒設定回應的拿到 undefined 不會連到真的
 * vi.mock 那個檔時回傳這裡的 hoyolab
 */
export const hoyolab = {
  fetchGameRoles: vi.fn(),
  fetchIndex: vi.fn(),
  fetchNote: vi.fn(),
  fetchAgents: vi.fn(),
  fetchAgentDetail: vi.fn(),
  fetchSignalIndex: vi.fn(),
  fetchSignalPools: vi.fn(),
  fetchWikiPortrait: vi.fn(),
  fetchCheckinInfo: vi.fn(),
  fetchCheckinHome: vi.fn(),
  signIn: vi.fn(),
  redeemCode: vi.fn(),
  appLogin: vi.fn(),
  verifyEmailCode: vi.fn(),
  tokensFromStoken: vi.fn(),
};
