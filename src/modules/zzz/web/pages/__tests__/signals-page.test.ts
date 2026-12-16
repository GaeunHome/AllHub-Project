import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_SESSION, TEST_SESSION, requireSession } from "@/dev/session-stub";
import { mocksOf, textOf } from "@/dev/test-helpers";
import { SIGNAL_CHANNELS, summarizeChannel, type ChannelStat, type SRankRecord } from "../../../lib/signals";
import { accountView } from "../../../dev/fixtures";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/navigation", () => import("@/dev/navigation-stub"));
vi.mock("next/server", () => ({ after: (work: () => void) => work() }));
vi.mock("../../../service/cached", () => ({ cachedAccounts: vi.fn(), cachedSignals: vi.fn() }));
vi.mock("../../../service/signals", () => ({ reportSignals: vi.fn() }));
vi.mock("../../cookie-flag", () => ({ refreshLoginAfter: vi.fn() }));

const cached = mocksOf(await import("../../../service/cached"), "cachedAccounts", "cachedSignals");
const { reportSignals } = await import("../../../service/signals");
const { SignalsArea } = await import("../signals-page");
const { SignalCard } = await import("../../components/signal-card");

const MINE = [accountView({ id: 1, uid: "1700000001", nickname: "繩匠 1" }), accountView({ id: 2, uid: "1700000002", nickname: "繩匠 2" })];
const s = (name: string, pulls: number, order: number, isUp: boolean, version: string): SRankRecord => ({ name, icon: null, pulls, isUp, order, version });
const stat = (channelId: ChannelStat["channelId"], total: number, sCount: number, pity: number): ChannelStat => ({ channelId, total, sCount, pity, remaining: null, versions: [] });
const STATS: Partial<Record<number, [ChannelStat, SRankRecord[]]>> = {
  2: [stat(2, 150, 2, 23), [s("葉瞬光", 77, 127, true, "3.3"), s("貓又", 50, 50, false, "3.2")]],
  3: [stat(3, 10, 0, 10), []],
  1: [stat(1, 140, 2, 0), [s("格莉絲", 70, 70, false, "3.1")]],
};
const READ = {
  ok: true as const,
  tickets: { encrypted: 3, master: 0, boopon: 7 },
  summaries: SIGNAL_CHANNELS.map((channel) => {
    const [row, records] = STATS[channel.id] ?? [stat(channel.id, 0, 0, 0), []];
    return summarizeChannel(channel, row, records);
  }),
  readAt: Date.now(),
};
const page = async (params: Record<string, string> = {}) => {
  const html = renderToStaticMarkup((await SignalsArea({ searchParams: Promise.resolve(params) })) as ReactElement);
  return { html, text: textOf(html, { spaced: true }) };
};

beforeEach(() => {
  requireSession.mockReset();
  vi.mocked(reportSignals).mockReset();
  cached.cachedAccounts.mockReset().mockResolvedValue(MINE);
  cached.cachedSignals.mockReset().mockResolvedValue(READ);
});

describe("調頻紀錄頁", () => {
  it("用登入者的 id 讀；?account= 是別人的帳號時改看自己的第一個帳號", async () => {
    requireSession.mockResolvedValue(OTHER_SESSION);

    await page({ account: "99" });

    expect(cached.cachedAccounts).toHaveBeenCalledWith(OTHER_SESSION.id);
    expect(cached.cachedSignals).toHaveBeenCalledExactlyOnceWith(OTHER_SESSION.id, 1);
  });

  it("?account= 是自己的第二個帳號_讀那個帳號；切換帳號的連結留在調頻紀錄頁", async () => {
    const { html } = await page({ account: "2" });

    expect(cached.cachedSignals).toHaveBeenCalledExactlyOnceWith(TEST_SESSION.id, 2);
    expect(html).toContain('href="/zzz/signals?account=1"');
  });

  it("手上的加密母帶、原裝母帶、邦布券", async () => {
    const { text } = await page();

    expect(text).toContain("加密母帶 3");
    expect(text).toContain("原裝母帶 0");
    expect(text).toContain("邦布券 7");
  });

  it("預設看第一個抽過的頻段：已墊、離保底、S 數、平均、歪了幾次，S 依版本新到舊、寫花了幾抽", async () => {
    const { text } = await page();

    expect(text).toContain("已墊 23 抽");
    expect(text).toContain("離保底 67 抽");
    expect(text).toContain("S 級 2 個");
    expect(text).toContain("平均 64 抽");
    expect(text).toContain("歪 1 次");
    expect(text.indexOf("3.3 版本")).toBeLessThan(text.indexOf("3.2 版本"));
    expect(text).toContain("貓又 歪 50 抽");
  });

  it("?channel= 換頻段；常駐不會歪，也不寫歪了幾次", async () => {
    const { text } = await page({ channel: "1" });

    expect(text).toContain("離保底 90 抽");
    expect(text).not.toContain("歪");
  });

  it("官方說的 S 比列得出來的多（常駐目前版本的紀錄官方沒有提供）_照實寫少了幾個", async () => {
    const { text } = await page({ channel: "1" });

    expect(text).toContain("還有 1 個 S 級官方沒有提供紀錄");
  });

  it("每個頻段都是連結，選中的標 aria-current；重映與迴響沒抽過不列", async () => {
    const { html, text } = await page();

    expect(html).toContain('href="/zzz/signals?account=1&amp;channel=3"');
    expect(html).toMatch(/aria-current="page"[^>]*>[\s\S]*?獨家頻段/);
    expect(text).not.toContain("獨家重映");
  });

  it("讀到的結果交給 reportSignals 在回應後回報系統狀態", async () => {
    await page();

    expect(reportSignals).toHaveBeenCalledWith(READ);
  });

  it("讀不到_寫出原因，保底與 S 都不出現", async () => {
    cached.cachedSignals.mockResolvedValue({ ok: false, message: "調頻紀錄暫時無法讀取", loginExpired: false, serviceDown: true, readAt: Date.now() });

    const { text } = await page();

    expect(text).toContain("調頻紀錄暫時無法讀取");
    expect(text).not.toContain("已墊 23 抽");
    expect(text).not.toContain("加密母帶");
  });

  it("還沒連結帳號_請他到絕區零頁連結，不讀調頻紀錄", async () => {
    cached.cachedAccounts.mockResolvedValue([]);

    const { html } = await page();

    expect(html).toContain('href="/zzz"');
    expect(cached.cachedSignals).not.toHaveBeenCalled();
  });
});

describe("絕區零頁的調頻紀錄摘要", () => {
  const card = async () => {
    const html = renderToStaticMarkup((await SignalCard({ account: MINE[0] })) as ReactElement);
    return { html, text: textOf(html, { spaced: true }) };
  };

  it("獨家與音擎頻段的已墊，點了到調頻紀錄頁", async () => {
    const { html, text } = await card();

    expect(text).toContain("獨家頻段");
    expect(text).toContain("已墊 23 抽");
    expect(text).toContain("已墊 10 抽");
    expect(html).toContain('href="/zzz/signals?account=1"');
    expect(cached.cachedSignals).toHaveBeenCalledWith(TEST_SESSION.id, 1);
  });

  it("讀不到_只在這一塊寫原因", async () => {
    cached.cachedSignals.mockResolvedValue({ ok: false, message: "調頻紀錄暫時無法讀取", loginExpired: false, serviceDown: true, readAt: Date.now() });

    expect((await card()).text).toContain("調頻紀錄暫時無法讀取");
  });
});
