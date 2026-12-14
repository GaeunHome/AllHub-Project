import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { stubCoreEnv } from "@/dev/test-env";
import { mocksOf } from "@/dev/test-helpers";
import { loginCookie } from "../../lib/cookie";
import { hoyolab, ok, role } from "../../dev/fixtures";
import type { StarrailAccountView } from "../../service/accounts";

vi.mock("@/core/auth", () => import("@/dev/session-stub"));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../../lib/hoyolab", async () => (await import("../../dev/fixtures")).hoyolab);
vi.mock("@/core/notify", { spy: true });

stubCoreEnv();

const { notify } = mocksOf(await import("@/core/notify"), "notify");
const { after } = await import("next/server");
const { linkAccount } = await import("../../service/link");
const { cachedAccounts } = await import("../../service/cached");
const { DailyNotePanel } = await import("../components/daily-note-panel");
const { AccountNote } = await import("../pages/home-card");

const getDb = setupTestDb();
let me: string;

const LOGGED_IN = loginCookie({ aid: "42", mid: "mid_x", stoken: "v2_stoken", ltoken: "v2_old_lt", cookieToken: "v2_old_ct" });
const EXPIRED = { ok: false, retcode: -100, message: "cookie 已失效", cookieInvalid: true };
const OFFLINE = { ok: false, retcode: null, message: "連不上 HoYoLAB（逾時或網路錯誤），請稍後再試", cookieInvalid: false };
const cookieInvalid = async () => (await cachedAccounts(me))[0].cookieInvalid;

/** 打開一次頁面 畫完再跑排進 after() 的工作 每次隔兩分鐘 一分鐘的換新冷卻已經過了 */
async function openWith(render: (account: StarrailAccountView) => Promise<unknown>) {
  vi.setSystemTime(Date.now() + 120_000);
  vi.mocked(after).mockClear();
  const [account] = await cachedAccounts(me);
  await render(account);
  for (const [task] of vi.mocked(after).mock.calls) await (task as () => Promise<unknown>)();
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  [me] = await insertTestUsers(getDb());
  Object.values(hoyolab).forEach((fn) => fn.mockReset());
  notify.mockReset().mockResolvedValue(undefined);
  hoyolab.fetchGameRoles.mockResolvedValue(ok([role()]));
  hoyolab.tokensFromStoken.mockResolvedValue({ ok: true, ltoken: "v2_new_lt", cookieToken: "v2_new_ct" });
  await linkAccount(me, LOGGED_IN);
  // ltoken 過期了 stoken 也被拒 例如改了密碼
  hoyolab.fetchDailyNote.mockResolvedValue(EXPIRED);
  hoyolab.tokensFromStoken.mockResolvedValue({ ok: false, retcode: -100, message: "HoYoLAB 的登入已失效（代碼 -100），請重新登入" });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("頁面讀到登入過期、stoken 也失效：login_expired 只寄一次", () => {
  it.each([
    ["星穹鐵道頁的即時便箋", (account: StarrailAccountView) => DailyNotePanel({ account })],
    ["首頁卡片的即時便箋", (account: StarrailAccountView) => AccountNote({ account })],
  ] as const)("%s：之後每次打開都不再寄；中間有一次連不上 HoYoLAB 也不清掉失效標記", async (_name, render) => {
    await openWith(render);
    await openWith(render);
    hoyolab.fetchDailyNote.mockResolvedValueOnce(OFFLINE);
    await openWith(render);
    await openWith(render);
    await openWith(render);

    expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ recipients: [me], kind: "login_expired" }));
    expect(await cookieInvalid()).toBe(true);
  });
});
