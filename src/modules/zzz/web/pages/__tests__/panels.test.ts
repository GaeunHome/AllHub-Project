import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, requireModule, requireSession } from "@/dev/session-stub";
import { escapeRegExp, markup, mocksOf, textOf, withoutScripts } from "@/dev/test-helpers";
import { accountView, agent, agentDetail, zzzNote } from "../../../dev/fixtures";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => import("@/dev/navigation-stub"));
vi.mock("@/core/ui/toast", () => import("@/dev/toast-stub"));
vi.mock("../../../service/cached", { spy: true });
vi.mock("../../../service/accounts", { spy: true });
vi.mock("../../../service/refresh", () => ({ refreshOwnCookie: vi.fn() }));

const cached = mocksOf(await import("../../../service/cached"), "cachedAccounts", "cachedNote", "cachedCheckin", "cachedRewards", "cachedAgents", "cachedAgent", "cachedRedeemHistory", "cachedWikiPortrait");
const accounts = mocksOf(await import("../../../service/accounts"), "syncCookieInvalid");
const { after } = await import("next/server");
const { NotePanel } = await import("../../components/note-panel");
const { CheckinPanel } = await import("../../components/checkin-panel");
const { AgentsPanel } = await import("../../components/agents-panel");
const { AgentArea } = await import("../agent-page");
const { AccountRow } = await import("../home-card");

const html = (node: unknown) => textOf(withoutScripts(markup(node as never)), { spaced: true });
const runAfter = async () => {
  for (const [task] of vi.mocked(after).mock.calls) await (task as () => Promise<unknown>)();
};
const noteOk = (overrides = {}) => ({ ok: true as const, note: zzzNote(overrides), fetchedAt: new Date(), cookieInvalid: false as const });
const MINE = [accountView({ id: 1, uid: "1700000001" }), accountView({ id: 2, uid: "1700000002" })];

beforeEach(() => {
  requireSession.mockReset();
  requireModule.mockClear();
  vi.mocked(after).mockReset();
  accounts.syncCookieInvalid.mockReset().mockResolvedValue(true);
  cached.cachedAccounts.mockReset().mockResolvedValue(MINE);
  cached.cachedNote.mockReset().mockResolvedValue(noteOk());
  cached.cachedCheckin.mockReset().mockResolvedValue({ ok: true, info: { isSigned: false, totalSignDay: 3 }, fetchedAt: new Date() });
  cached.cachedRewards.mockReset().mockResolvedValue({ ok: true, rewards: { month: 12, awards: [{ name: "菲林底片", icon: null, count: 20 }] }, fetchedAt: new Date() });
  cached.cachedAgents.mockReset().mockResolvedValue({ ok: true, agents: [agent()], fetchedAt: new Date() });
  cached.cachedAgent.mockReset().mockResolvedValue({ ok: true, agent: null, fetchedAt: new Date() });
  cached.cachedRedeemHistory.mockReset().mockResolvedValue([]);
  cached.cachedWikiPortrait.mockReset().mockResolvedValue(null);
});

describe("即時便箋：cookie 失效標記看這一塊", () => {
  it("用登入者與這個帳號的 id 讀；電量是大數字，回滿時間與清單都在", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);
    const text = html(await NotePanel({ account: MINE[1] }));

    expect(cached.cachedNote).toHaveBeenCalledWith(OTHER_SESSION.id, 2);
    expect(text).toMatch(/182 \/240/);
    expect(text).toMatch(/回滿/);
    expect(text).toMatch(/刮刮樂 未完成/);
  });

  it("HoYoLAB 說 cookie 失效、帳號上還沒標_回應送出後寫回失效標記", async () => {
    cached.cachedNote.mockResolvedValue({ ok: false, message: "HoYoLAB cookie 已失效", loginExpired: false, cookieInvalid: true });

    expect(html(await NotePanel({ account: MINE[0] }))).toContain("HoYoLAB cookie 已失效");
    await runAfter();
    expect(accounts.syncCookieInvalid).toHaveBeenCalledWith(TEST_SESSION.id, 1, true);
  });

  it("登入過期而且有 stoken_不動標記，只排換新", async () => {
    cached.cachedNote.mockResolvedValue({ ok: false, message: "正在自動換新", loginExpired: true, cookieInvalid: false });

    await NotePanel({ account: accountView({ id: 1, cookieInvalid: true }) });
    await runAfter();

    expect(accounts.syncCookieInvalid).not.toHaveBeenCalled();
  });
});

describe("每日簽到", () => {
  it("本月已簽 N 天；今天還沒簽有簽到按鈕，簽過了寫今天已簽到", async () => {
    const text = html(await CheckinPanel({ account: MINE[0] }));
    expect(text).toMatch(/本月已簽 3 天/);
    expect(text).toContain("簽到");
    expect(text).toContain("×20");

    cached.cachedCheckin.mockResolvedValue({ ok: true, info: { isSigned: true, totalSignDay: 4 }, fetchedAt: new Date() });
    expect(html(await CheckinPanel({ account: MINE[0] }))).toContain("今天已簽到");
  });
});

describe("我的代理人", () => {
  it("每一格連到代理人詳情，帶著這個帳號", async () => {
    const out = markup(await AgentsPanel({ account: MINE[1] }));

    expect(out).toContain('href="/zzz/agents/1191?account=2"');
    expect(textOf(out, { spaced: true })).toContain("艾蓮");
  });
});

describe("代理人詳情頁（/zzz/agents/[agentId]）", () => {
  const area = (agentId: string, account?: string) => AgentArea({ params: Promise.resolve({ agentId }), searchParams: Promise.resolve(account ? { account } : {}) });

  it.each(["1191abc", "0", "-1", "1.5", "1e3", "abc", "", "99999999999"])("代理人 id %j 不是 integer 範圍的正整數_404，不向 HoYoLAB 查", async (agentId) => {
    await expect(area(agentId)).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
    expect(cached.cachedAgent).not.toHaveBeenCalled();
  });

  it("?account= 是別人的帳號 id_當作不存在，改看自己的第一個帳號；用登入者的 id 讀", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    await area("1191", "99");

    expect(requireModule).toHaveBeenCalledWith("zzz");
    expect(cached.cachedAccounts).toHaveBeenCalledWith(OTHER_SESSION.id);
    expect(cached.cachedAgent).toHaveBeenCalledWith(OTHER_SESSION.id, 1, 1191);
  });

  const FULL = "https://act-upload.hoyoverse.com/event-ugc-hoyowiki/full-1191.png";
  const BUST = agentDetail().portrait!;

  it("有百科頁_用代理人的百科頁與造型讀全身立繪，畫在左邊的舞台；不再畫胸像", async () => {
    cached.cachedAgent.mockResolvedValue({ ok: true, agent: agentDetail({ wikiEntry: 312, skinName: "夏日浪潮" }), fetchedAt: new Date() });
    cached.cachedWikiPortrait.mockResolvedValue(FULL);

    const out = markup((await area("1191", "1")) as never);

    expect(cached.cachedWikiPortrait).toHaveBeenCalledWith(312, "夏日浪潮");
    expect(out).toMatch(new RegExp(`class="zzz-stage"[\\s\\S]*src="${escapeRegExp(FULL)}"`));
    expect(out).not.toContain(BUST);
  });

  it("讀不到百科的立繪_退回戰績的胸像（照胸像的比例），畫面照樣能用", async () => {
    cached.cachedAgent.mockResolvedValue({ ok: true, agent: agentDetail(), fetchedAt: new Date() });

    const out = markup((await area("1191", "1")) as never);

    expect(out).not.toContain('class="zzz-stage"');
    expect(out).toMatch(new RegExp(`class="zzz-portrait"[\\s\\S]*src="${escapeRegExp(BUST)}"`));
  });

  it("沒有百科頁（新角色）_不去讀百科，直接用胸像", async () => {
    cached.cachedAgent.mockResolvedValue({ ok: true, agent: agentDetail({ wikiEntry: null }), fetchedAt: new Date() });

    await area("1191", "1");

    expect(cached.cachedWikiPortrait).not.toHaveBeenCalled();
  });

  it("這個帳號沒有這個代理人_說沒有；還沒連結帳號_請先連結", async () => {
    expect(html(await area("1191", "2"))).toContain("這個帳號沒有這個代理人");

    cached.cachedAccounts.mockResolvedValue([]);
    expect(html(await area("1191"))).toContain("還沒有連結 HoYoLAB 帳號");
  });
});

describe("首頁卡片：電量、回滿時間、今日活躍度與簽到", () => {
  it("跟絕區零頁讀同一份快取；簽到過了寫今天已簽到", async () => {
    cached.cachedCheckin.mockResolvedValue({ ok: true, info: { isSigned: true, totalSignDay: 4 }, fetchedAt: new Date() });

    const text = html(await AccountRow({ account: MINE[0] }));

    expect(cached.cachedNote).toHaveBeenCalledWith(TEST_SESSION.id, 1);
    expect(text).toMatch(/182 \/240/);
    expect(text).toMatch(/今日活躍度 300\/400/);
    expect(text).toMatch(/本月已簽 4 天 今天已簽到/);
  });

  it("cookie 失效_寫出來並連到絕區零頁重新連結", async () => {
    cached.cachedNote.mockResolvedValue({ ok: false, message: "HoYoLAB cookie 已失效", loginExpired: false, cookieInvalid: true });

    expect(html(await AccountRow({ account: MINE[0] }))).toContain("到絕區零頁重新連結");
  });
});
