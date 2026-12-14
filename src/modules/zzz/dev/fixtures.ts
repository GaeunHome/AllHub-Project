import { vi } from "vitest";
import type { GameRole, ZzzIndex } from "../lib/responses";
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

/** 頁面拿到的帳號 欄位跟 service 的 ZzzAccountView 一樣 不含 cookie */
type AccountView = Pick<ZzzAccount, "id" | "uid" | "nickname" | "region" | "level" | "cookieInvalid">;

export const accountView = (overrides: Partial<AccountView> = {}): AccountView => ({
  id: 3,
  uid: "1700000003",
  nickname: "繩匠",
  region: "prod_gf_sg",
  level: 50,
  cookieInvalid: false,
  ...overrides,
});

/**
 * lib/hoyolab 的替身 沒設定回應的拿到 undefined 不會連到真的
 * vi.mock 那個檔時回傳這裡的 hoyolab
 */
export const hoyolab = {
  fetchGameRoles: vi.fn(),
  fetchIndex: vi.fn(),
  appLogin: vi.fn(),
  verifyEmailCode: vi.fn(),
  tokensFromStoken: vi.fn(),
};
