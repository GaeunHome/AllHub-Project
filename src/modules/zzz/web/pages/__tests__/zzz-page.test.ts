import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, requireModule, requireSession } from "@/dev/session-stub";
import { markup, mocksOf, textOf, withoutScripts } from "@/dev/test-helpers";
import { accountView, zzzIndex } from "../../../dev/fixtures";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => import("@/dev/navigation-stub"));
vi.mock("@/core/ui/toast", () => import("@/dev/toast-stub"));
vi.mock("../../../service/cached", { spy: true });

const cached = mocksOf(await import("../../../service/cached"), "cachedAccounts", "cachedIndex");
const { after } = await import("next/server");
const { AccountArea } = await import("../zzz-page");
const { AccountProfile } = await import("../../components/account-profile");

const view = (id: number, uid: string) => accountView({ id, uid, nickname: `角色 ${id}`, region: "prod_gf_jp" });
const MINE = [view(1, "1300000001"), view(2, "1300000002")];

/**
 * 頁面交給各區塊的帳號 id 看 account 或 accountId 屬性
 * 只看元素樹 不實際算繪要向 HoYoLAB 查詢的區塊
 */
function accountIdsIn(node: ReactNode, found = new Set<number>()): Set<number> {
  if (Array.isArray(node)) node.forEach((child) => accountIdsIn(child, found));
  else if (isValidElement<{ account?: { id: number }; accountId?: number; children?: ReactNode }>(node)) {
    if (node.props.account) found.add(node.props.account.id);
    if (typeof node.props.accountId === "number") found.add(node.props.accountId);
    accountIdsIn(node.props.children, found);
  }
  return found;
}

const area = (account?: string) => AccountArea({ searchParams: Promise.resolve(account ? { account } : {}) });

beforeEach(() => {
  requireSession.mockReset();
  requireModule.mockClear();
  vi.mocked(after).mockReset();
  cached.cachedAccounts.mockReset().mockResolvedValue(MINE);
  cached.cachedIndex.mockReset().mockResolvedValue({ ok: true, index: zzzIndex(), fetchedAt: new Date(), cookieInvalid: false });
});

describe("絕區零頁：一次只看自己的一個帳號", () => {
  it("先檢查 zzz 的模組權限，帳號清單用登入者的 id 讀", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    await area();

    expect(requireModule).toHaveBeenCalledWith("zzz");
    expect(cached.cachedAccounts).toHaveBeenCalledWith(OTHER_SESSION.id);
  });

  it("?account= 是自己的帳號_顯示那個帳號", async () => {
    expect([...accountIdsIn(await area("2"))]).toEqual([2]);
  });

  it("?account= 是別人的帳號 id_當作不存在，改看自己的第一個帳號", async () => {
    expect([...accountIdsIn(await area("99"))]).toEqual([1]);
  });

  it("還沒連結任何帳號_顯示連結的入口", async () => {
    cached.cachedAccounts.mockResolvedValue([]);

    expect(textOf(markup(await area()))).toContain("連結 HoYoLAB 帳號");
  });
});

describe("帳號的名牌：戰績首頁的頭像與統計", () => {
  it("用登入者的 id 加這個帳號的 id 讀；寫出伺服器、UID、等級與統計", async () => {
    const html = markup(await AccountProfile({ account: view(2, "1300000002") }));

    expect(cached.cachedIndex).toHaveBeenCalledWith(TEST_SESSION.id, 2);
    expect(textOf(html, { spaced: true })).toContain("亞服");
    expect(html).toContain("1300000002");
    expect(textOf(html, { spaced: true })).toMatch(/活躍天數\s*120/);
    expect(textOf(html, { spaced: true })).toMatch(/繩網信譽\s*繩網信譽 50/);
  });

  it("讀不到的統計寫「—」，不寫 null", async () => {
    cached.cachedIndex.mockResolvedValue({ ok: true, index: zzzIndex({ agents: null }), fetchedAt: new Date(), cookieInvalid: false });

    const text = textOf(withoutScripts(markup(await AccountProfile({ account: view(2, "1300000002") }))), { spaced: true });

    expect(text).toMatch(/代理人\s*—/);
    expect(text).not.toContain("null");
  });

  it("讀不到_原因留在這一塊；有 stoken 時在回應後換新（cookie 失效標記交給即時便箋）", async () => {
    cached.cachedIndex.mockResolvedValue({ ok: false, message: "HoYoLAB 的登入過期了，正在自動換新，過幾秒重新整理就好", loginExpired: true, cookieInvalid: false });

    const html = markup(await AccountProfile({ account: view(2, "1300000002") }));

    expect(textOf(html)).toContain("正在自動換新");
    expect(after).toHaveBeenCalledOnce();
  });

  // 換新被拒時會標失效並寄通知 頁面若先清掉標記 每次打開都會再寄一次
  it("已經標成失效、這次讀到登入過期（有 stoken）_不清掉失效標記，只排換新", async () => {
    cached.cachedIndex.mockResolvedValue({ ok: false, message: "HoYoLAB 的登入過期了，正在自動換新，過幾秒重新整理就好", loginExpired: true, cookieInvalid: false });

    markup(await AccountProfile({ account: accountView({ id: 2, cookieInvalid: true }) }));

    expect(after).toHaveBeenCalledOnce();
  });

  it("cookie 失效_帳號上標出來，請重新連結", async () => {
    cached.cachedIndex.mockResolvedValue({ ok: false, message: "HoYoLAB cookie 已失效", loginExpired: false, cookieInvalid: true });

    const html = markup(await AccountProfile({ account: accountView({ id: 2, cookieInvalid: true }) }));

    expect(textOf(html)).toContain("cookie 已失效，請重新連結");
    expect(after).not.toHaveBeenCalled();
  });
});

describe("頁首：跟星穹鐵道一樣用官方標誌（站長要的遊戲圖示）", () => {
  it("標誌就是 h1，alt 是模組名稱", async () => {
    const { ZzzBanner } = await import("../../components/zzz-banner");
    const html = await markup(ZzzBanner({ info: { id: "zzz", name: "絕區零", href: "/zzz", description: "", icon: "/icons/ui/videotape.svg", accent: "violet" } }));

    expect(html).toMatch(/<h1[^>]*>.*<img[^>]*alt="絕區零"[^>]*src="\/images\/zzz-logo.png"|<h1[^>]*>.*<img[^>]*src="\/images\/zzz-logo.png"[^>]*alt="絕區零"/);
  });
});
