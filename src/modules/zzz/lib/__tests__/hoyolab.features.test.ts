import { describe, expect, it, vi } from "vitest";
import { fakeFetch } from "@/dev/fake-fetch";

const { fetchAgentDetail, fetchAgents, fetchCheckinHome, fetchCheckinInfo, fetchNote, fetchSignalIndex, fetchSignalPools, fetchWikiPortrait, redeemCode, signIn } = await import("../hoyolab");

const COOKIE = "ltoken_v2=v2_top_secret; ltuid_v2=42; ltmid_v2=m; stoken=v2_stoken";
const ok = (data: unknown) => Response.json({ retcode: 0, message: "OK", data });
const endpoint = (url: string) => `${new URL(url).origin}${new URL(url).pathname}`;
const headersOf = (call: { init: RequestInit }) => call.init.headers as Record<string, string>;
const record = "https://sg-act-public-api.hoyolab.com/event/game_record_zzz/api/zzz";

describe("戰績類（game_record_zzz）：帶 server、role_id 與 DS，cookie 拿掉 stoken", () => {
  it.each([
    ["即時便箋", () => fetchNote(COOKIE, "1700000001", "prod_gf_sg"), `${record}/note`, { server: "prod_gf_sg", role_id: "1700000001" }],
    ["代理人清單", () => fetchAgents(COOKIE, "1700000001", "prod_gf_sg"), `${record}/avatar/basic`, { server: "prod_gf_sg", role_id: "1700000001" }],
  ])("%s", async (_name, run, url, query) => {
    const hoyolab = fakeFetch(() => ok({}));
    vi.stubGlobal("fetch", hoyolab.impl);

    await run();

    expect(endpoint(hoyolab.urls[0])).toBe(url);
    expect(Object.fromEntries(new URL(hoyolab.urls[0]).searchParams)).toEqual(query);
    expect(headersOf(hoyolab.calls[0]).ds).toMatch(/^\d+,[a-z0-9]{6},[0-9a-f]{32}$/);
    expect(headersOf(hoyolab.calls[0]).Cookie).not.toContain("stoken");
  });

  it("語言照 genshin.py 的 get_ds_headers 兩個標頭都送 zh-tw（站長選亞服時很多地方是英文：新的 act 介面看 x-rpc-lang）", async () => {
    const hoyolab = fakeFetch(() => ok({}));
    vi.stubGlobal("fetch", hoyolab.impl);

    await fetchNote(COOKIE, "1700000001", "prod_gf_jp");
    await fetchAgents(COOKIE, "1700000001", "prod_gf_jp");
    await fetchAgentDetail(COOKIE, "1700000001", "prod_gf_jp", 1191);
    await fetchCheckinHome(COOKIE);

    for (const call of hoyolab.calls) expect(headersOf(call)).toMatchObject({ "x-rpc-lang": "zh-tw", "x-rpc-language": "zh-tw" });
  });

  it("代理人詳情：一次只問一個代理人（id_list[]），照 genshin.py 帶 need_wiki", async () => {
    const hoyolab = fakeFetch(() => ok({ avatar_list: [] }));
    vi.stubGlobal("fetch", hoyolab.impl);

    await fetchAgentDetail(COOKIE, "1700000001", "prod_gf_sg", 1191);

    const url = new URL(hoyolab.urls[0]);
    expect(endpoint(hoyolab.urls[0])).toBe(`${record}/avatar/info`);
    expect(url.searchParams.getAll("id_list[]")).toEqual(["1191"]);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ need_wiki: "true", server: "prod_gf_sg", role_id: "1700000001" });
  });
});

describe("HoYoWiki 的代理人頁（全身立繪）：公開的百科，不帶 cookie", () => {
  it("GET entry_page 帶 entry_page_id；x-rpc-wiki_app 是 zzz（沒帶會回原神的資料）、語言是 zh-tw；沒有 Cookie 與 DS", async () => {
    const wiki = fakeFetch(() => ok({ page: { modules: [] } }));
    vi.stubGlobal("fetch", wiki.impl);

    await fetchWikiPortrait(537, null);

    expect(endpoint(wiki.urls[0])).toBe("https://sg-wiki-api-static.hoyolab.com/hoyowiki/zzz/wapi/entry_page");
    expect(Object.fromEntries(new URL(wiki.urls[0]).searchParams)).toEqual({ entry_page_id: "537" });
    expect(headersOf(wiki.calls[0])).toMatchObject({ "x-rpc-wiki_app": "zzz", "x-rpc-language": "zh-tw", Referer: "https://wiki.hoyolab.com/" });
    expect(Object.keys(headersOf(wiki.calls[0]))).not.toContain("Cookie");
    expect(Object.keys(headersOf(wiki.calls[0]))).not.toContain("ds");
  });
});

describe("調頻統計（nap_gacha_record）：帶 uid、region、lang，只靠 HoYoLAB 的 cookie，不帶 DS、不用活動登入", () => {
  const signals = "https://sg-act-public-api.hoyolab.com/event/nap_gacha_record/api/zzz";

  it("首頁、目前版本的各期、以前的版本（vers 用逗號接）", async () => {
    const hoyolab = fakeFetch(() => ok({ list: [] }));
    vi.stubGlobal("fetch", hoyolab.impl);

    await fetchSignalIndex(COOKIE, "1700000001", "prod_gf_sg");
    await fetchSignalPools(COOKIE, "1700000001", "prod_gf_sg", 2, null);
    await fetchSignalPools(COOKIE, "1700000001", "prod_gf_sg", 3, ["3.2", "3.1"]);

    expect(hoyolab.urls.map(endpoint)).toEqual([`${signals}/index`, `${signals}/cur_pool_stat`, `${signals}/hist_pool_stat`]);
    expect(hoyolab.urls.map((url) => Object.fromEntries(new URL(url).searchParams))).toEqual([
      { uid: "1700000001", region: "prod_gf_sg", lang: "zh-tw" },
      { uid: "1700000001", region: "prod_gf_sg", lang: "zh-tw", gacha_type: "2" },
      { uid: "1700000001", region: "prod_gf_sg", lang: "zh-tw", gacha_type: "3", vers: "3.2,3.1" },
    ]);
    for (const call of hoyolab.calls) {
      expect(headersOf(call).ds).toBeUndefined();
      expect(headersOf(call).Cookie).not.toContain("stoken");
      expect(headersOf(call)).toMatchObject({ Origin: "https://act.hoyolab.com", "x-rpc-lang": "zh-tw" });
    }
  });

  it("沒登入（-100）_cookie 被拒", async () => {
    vi.stubGlobal("fetch", fakeFetch(() => Response.json({ retcode: -100, message: "Please login", data: null })).impl);

    expect(await fetchSignalIndex(COOKIE, "1700000001", "prod_gf_sg")).toMatchObject({ ok: false, retcode: -100, cookieInvalid: true });
  });
});

describe("每日簽到（luna/zzz/os）：act_id e202406031448091，標頭 x-rpc-signgame: zzz", () => {
  it("info 與 home 是 GET、sign 是 POST JSON", async () => {
    const hoyolab = fakeFetch(() => ok({ total_sign_day: 1, is_sign: false, awards: [], month: 12 }));
    vi.stubGlobal("fetch", hoyolab.impl);

    await fetchCheckinInfo(COOKIE);
    await fetchCheckinHome(COOKIE);
    await signIn(COOKIE);

    expect(hoyolab.urls.map(endpoint)).toEqual([
      "https://sg-public-api.hoyolab.com/event/luna/zzz/os/info",
      "https://sg-public-api.hoyolab.com/event/luna/zzz/os/home",
      "https://sg-public-api.hoyolab.com/event/luna/zzz/os/sign",
    ]);
    for (const url of hoyolab.urls.slice(0, 2)) expect(new URL(url).searchParams.get("act_id")).toBe("e202406031448091");
    expect(hoyolab.calls.map((call) => headersOf(call)["x-rpc-signgame"])).toEqual(["zzz", "zzz", "zzz"]);
    expect(hoyolab.calls[2].init.method).toBe("POST");
    expect(hoyolab.calls[2].body).toEqual({ act_id: "e202406031448091", lang: "zh-tw" });
  });
});

describe("兌換碼（webExchangeCdkeyRisk）", () => {
  it("POST 到絕區零的兌換介面，game_biz 是 nap_global，Origin 是官方兌換頁；沒貼 account_id_v2 用 ltuid_v2 補上", async () => {
    const hoyolab = fakeFetch(() => Response.json({ retcode: 0, message: "OK", data: {} }));
    vi.stubGlobal("fetch", hoyolab.impl);

    expect(await redeemCode(COOKIE, "1700000001", "prod_gf_sg", "ZZZGIFT")).toMatchObject({ ok: true });

    const [call] = hoyolab.calls;
    expect(call.url).toBe("https://public-operation-nap.hoyoverse.com/common/apicdkey/api/webExchangeCdkeyRisk");
    expect(call.init.method).toBe("POST");
    expect(call.body).toMatchObject({ cdkey: "ZZZGIFT", game_biz: "nap_global", region: "prod_gf_sg", uid: "1700000001", lang: "zh-tw" });
    expect(headersOf(call)).toMatchObject({ Origin: "https://zenless.hoyoverse.com" });
    expect(headersOf(call).Cookie).toContain("account_id_v2=42");
    expect(headersOf(call).Cookie).not.toContain("stoken");
  });
});
