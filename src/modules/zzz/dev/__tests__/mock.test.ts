import { describe, expect, it } from "vitest";
import { mockRequest } from "@/dev/mock-request";
import { interpretAppLogin, interpretEmailVerify, interpretTokens, verifyTicketOf, aigisHeader } from "../../lib/passport";
import { parseAgentDetail, parseAgents } from "../../lib/agents";
import { parseActiveCodes } from "../../lib/codes";
import { interpretRedeem, redeemVerdict } from "../../lib/redeem";
import { interpretSign, interpretWith, parseCheckinHome, parseCheckinInfo, parseGameRoles, parseIndex, parseNote } from "../../lib/responses";
import { serverLabel } from "../../lib/roles";
import { parseSignalIndex, parseSignalPools } from "../../lib/signals";
import { parseWikiPortrait } from "../../lib/wiki";
import { handle } from "../mock.mjs";

const ROLES = "/account/binding/api/getUserGameRolesByCookie";
const INDEX = "/event/game_record_zzz/api/zzz/index";
const roles = (cookie: string, gameBiz = "nap_global") => mockRequest(handle, `${ROLES}?game_biz=${gameBiz}`, { headers: { Cookie: cookie } });

describe("假的角色查詢：同一個介面，只回絕區零（nap_global）的", () => {
  it("nap_global_回絕區零的角色，用正式的解析讀得懂，伺服器是絕區零的四個之一", async () => {
    const reply = await roles("ltoken_v2=t; ltuid_v2=1");
    const result = interpretWith(reply.data, parseGameRoles);

    expect(result).toEqual({ ok: true, data: [{ uid: "1700000001", nickname: "繩匠", region: "prod_gf_sg", regionName: "TW, HK, MO", level: 50 }] });
    expect(serverLabel("prod_gf_sg")).toBe("台港澳服");
  });

  it("星穹鐵道（hkrpg_global）或沒帶 game_biz_不回應，交給別的模組的假服務", async () => {
    expect((await roles("ltoken_v2=t; ltuid_v2=1", "hkrpg_global")).handled).toBe(false);
    expect((await mockRequest(handle, ROLES, { headers: { Cookie: "ltoken_v2=t; ltuid_v2=1" } })).handled).toBe(false);
  });

  it("ltuid_v2 以 2 開頭_台港澳服與美服各一個角色（連結時要選伺服器）；ltoken_v2=expired_-100", async () => {
    const two = interpretWith((await roles("ltoken_v2=t; ltuid_v2=223456")).data, parseGameRoles);

    expect(two.ok && two.data.map((role) => serverLabel(role.region))).toEqual(["台港澳服", "美服"]);
    expect((await roles("ltoken_v2=expired; ltuid_v2=1")).data).toMatchObject({ retcode: -100 });
  });
});

describe("假的戰績首頁（index）", () => {
  it("每個欄位都讀得到；頭像網址指到假的 CDN，回一張佔位圖", async () => {
    const reply = await mockRequest(handle, `${INDEX}?server=prod_gf_sg&role_id=1700000001`, { headers: { Cookie: "ltoken_v2=t; ltuid_v2=1" } });
    const result = interpretWith(reply.data, parseIndex);

    expect(result.ok && result.data.missing).toEqual([]);
    const avatar = new URL(result.ok ? result.data.avatar! : "");
    const picture = await mockRequest(handle, avatar.pathname);
    expect(picture.image).toMatchObject({ label: "繩01", width: 128, height: 128 });
  });

  it("ltoken_v2=private_資料沒有公開（10102）；ltoken_v2=expired_-100", async () => {
    const read = (cookie: string) => mockRequest(handle, `${INDEX}?server=prod_gf_sg&role_id=1700000001`, { headers: { Cookie: cookie } });

    expect((await read("ltoken_v2=private; ltuid_v2=1")).data).toMatchObject({ retcode: 10102 });
    expect((await read("ltoken_v2=expired; ltuid_v2=1")).data).toMatchObject({ retcode: -100 });
  });
});

describe("假的帳號密碼登入：圖形驗證 → email 驗證 → 成功，用正式的解析讀得懂", () => {
  const login = (headers: Record<string, string> = {}) => mockRequest(handle, "/account/ma-passport/api/appLoginByPassword", { method: "POST", body: "{}", headers });
  const headerOf = (reply: Awaited<ReturnType<typeof login>>) => (name: string) => reply.headers[name] ?? null;

  it("一步一步走完，最後拿到 stoken；用 stoken 換新每次拿到不同的 token", async () => {
    const first = await login();
    const captcha = interpretAppLogin(first.data, headerOf(first));
    expect(captcha).toMatchObject({ kind: "captcha" });

    const solved = aigisHeader("mock-session", { captcha_id: "mock-captcha", lot_number: "a", pass_token: "b", gen_time: "c", captcha_output: "d" });
    const second = await login({ "x-rpc-aigis": solved });
    const email = interpretAppLogin(second.data, headerOf(second));
    expect(email).toMatchObject({ kind: "email" });

    const verify = email.kind === "email" ? email.verify : "";
    const checked = await mockRequest(handle, "/account/ma-verifier/api/verifyActionTicketPartly", { method: "POST", body: JSON.stringify({ action_ticket: verifyTicketOf(verify), email_captcha: "123456" }) });
    expect(interpretEmailVerify(checked.data)).toEqual({ ok: true });

    const third = await login({ "x-rpc-verify": verify });
    expect(interpretAppLogin(third.data, headerOf(third))).toEqual({ kind: "ok", stoken: "v2_mock_stoken", mid: "mock_mid", aid: "1" });

    const refresh = () => mockRequest(handle, "/account/ma-passport/token/getBySToken", { method: "POST", body: "{}", headers: { Cookie: "stoken=v2_mock_stoken; mid=mock_mid" } });
    const [a, b] = [interpretTokens((await refresh()).data), interpretTokens((await refresh()).data)];
    expect(a.ok && b.ok && a.ltoken !== b.ltoken).toBe(true);
  });
});

const COOKIE = { Cookie: "ltoken_v2=t; ltuid_v2=1" };
const record = (path: string, roleId = "1700000001") => mockRequest(handle, `/event/game_record_zzz/api/zzz/${path}${path.includes("?") ? "&" : "?"}server=prod_gf_sg&role_id=${roleId}`, { headers: COOKIE });
const imageOf = async (url: string | null) => (await mockRequest(handle, new URL(url!).pathname)).image;

describe("假的調頻統計：用正式的解析讀得懂，數字前後對得上", () => {
  const signal = (path: string, query = "", cookie = COOKIE) => mockRequest(handle, `/event/nap_gacha_record/api/zzz/${path}?uid=1700000001&region=prod_gf_sg&lang=zh-tw${query}`, { headers: cookie });
  const recordsOf = async (channelId: number, versions: string[], current: string) => {
    const now = interpretWith((await signal("cur_pool_stat", `&gacha_type=${channelId}`)).data, parseSignalPools);
    const past = versions.filter((version) => version !== current);
    const old = past.length > 0 ? interpretWith((await signal("hist_pool_stat", `&gacha_type=${channelId}&vers=${past.join(",")}`)).data, parseSignalPools) : null;
    return [...(now.ok ? now.data.records : []), ...(old?.ok ? old.data.records : [])];
  };

  it("首頁：調頻券與四個頻段都讀得懂，沒有缺欄位與認不得的類型", async () => {
    const index = interpretWith((await signal("index")).data, parseSignalIndex);

    expect(index.ok && index.data.missing).toEqual([]);
    expect(index.ok && index.data.unknown).toEqual([]);
    expect(index.ok && index.data.stats.map((stat) => stat.channelId)).toEqual([2, 3, 5, 1]);
    expect(index.ok && Object.values(index.data.tickets).every((count) => count !== null)).toBe(true);
  });

  it("每個頻段列出的 S 花的抽數加起來等於總抽數減已墊；常駐目前版本的 S 官方不提供，少列一個；獨家有一個歪；圖是佔位圖", async () => {
    const index = interpretWith((await signal("index")).data, parseSignalIndex);
    if (!index.ok) throw new Error("讀不到首頁");

    for (const stat of index.data.stats) {
      const records = await recordsOf(stat.channelId, stat.versions, index.data.currentVersion ?? "");
      if (stat.channelId === 1) {
        expect(stat.sCount - records.length).toBe(1);
        continue;
      }
      expect(records).toHaveLength(stat.sCount);
      expect(records.reduce((sum, row) => sum + row.pulls, 0)).toBe(stat.total - stat.pity);
      if (stat.channelId === 2) expect(records.filter((row) => row.isUp === false)).toHaveLength(1);
    }
    const [first] = await recordsOf(2, ["3.3"], "3.3");
    expect(await imageOf(first.icon)).toMatchObject({ label: expect.any(String) });
  });

  it("ltoken_v2=expired_-100", async () => {
    expect((await signal("index", "", { Cookie: "ltoken_v2=expired; ltuid_v2=42" })).data).toMatchObject({ retcode: -100 });
  });
});

describe("假的即時便箋、代理人與詳情：用正式的解析讀得懂，欄位都在", () => {
  it("即時便箋：每個欄位都讀得到；小號沒有麗都週記", async () => {
    const note = interpretWith((await record("note")).data, parseNote);
    const small = interpretWith((await record("note", "1000000002")).data, parseNote);

    expect(note.ok && note.data.missing).toEqual([]);
    expect(note.ok && note.data.battery).toBe(182);
    expect(small.ok && small.data.weekly).toBeNull();
  });

  it("代理人清單：屬性與職業都認得；頭像是佔位圖", async () => {
    const list = interpretWith((await record("avatar/basic")).data, parseAgents);

    expect(list.ok && list.data.missing).toEqual([]);
    expect(list.ok && list.data.unknown).toEqual([]);
    expect(list.ok && list.data.agents.length).toBeGreaterThan(5);
    expect(await imageOf(list.ok ? list.data.agents[0].image : null)).toMatchObject({ label: "艾蓮" });
  });

  it("代理人詳情：一次一個；立繪、音擎與驅動光碟的圖都是佔位圖；安比少一件光碟；沒有的代理人回空清單", async () => {
    const detail = interpretWith((await record("avatar/info?id_list[]=1191&need_wiki=true")).data, (data) => parseAgentDetail(data, 1191));
    const anby = interpretWith((await record("avatar/info?id_list[]=1011&need_wiki=true")).data, (data) => parseAgentDetail(data, 1011));
    const none = interpretWith((await record("avatar/info?id_list[]=9999&need_wiki=true")).data, (data) => parseAgentDetail(data, 9999));

    const agent = detail.ok ? detail.data.agent : null;
    expect(detail.ok && detail.data.missing).toEqual([]);
    expect(agent?.discs).toHaveLength(6);
    expect(agent?.stats.map((stat) => stat.name)).toContain("衝擊力");
    expect(await imageOf(agent!.portrait)).toMatchObject({ label: "艾蓮" });
    expect(await imageOf(agent!.weapon!.icon)).toBeDefined();
    expect(await imageOf(agent!.discs[0].icon)).toBeDefined();
    expect(anby.ok && anby.data.agent?.discs).toHaveLength(5);
    expect(none.ok && none.data.agent).toBeNull();
  });

  it("代理人詳情帶百科頁：用正式的解析讀得懂；全身立繪是 900×1420 的佔位圖；星見雅穿著造型對到造型的立繪；凱撒還沒有百科頁；沒帶 x-rpc-wiki_app 讀不到立繪", async () => {
    const detailOf = async (id: number) => {
      const read = interpretWith((await record(`avatar/info?id_list[]=${id}&need_wiki=true`)).data, (data) => parseAgentDetail(data, id));
      return read.ok ? read.data.agent! : null;
    };
    const wiki = async (entry: number, skin: string | null, headers: Record<string, string> = { "x-rpc-wiki_app": "zzz" }) =>
      interpretWith((await mockRequest(handle, `/hoyowiki/zzz/wapi/entry_page?entry_page_id=${entry}`, { headers })).data, (data) => parseWikiPortrait(data, skin));
    const portraitOf = async (entry: number, skin: string | null) => {
      const read = await wiki(entry, skin);
      return read.ok ? read.data.portrait : null;
    };

    const ellen = await detailOf(1191);
    expect(ellen).toMatchObject({ wikiEntry: 1191, skinName: null });
    expect(await imageOf(await portraitOf(1191, null))).toEqual({ label: "艾蓮 全身", width: 900, height: 1420 });

    const miyabi = await detailOf(1091);
    expect(miyabi).toMatchObject({ wikiEntry: 1091, skinName: "銀庭花信" });
    expect(await imageOf(await portraitOf(1091, miyabi!.skinName))).toMatchObject({ label: "星見雅 銀庭花信" });
    expect(await imageOf(miyabi!.portrait)).toMatchObject({ label: "星見雅" });

    expect((await detailOf(1381))?.wikiEntry).toBeNull();
    expect(await wiki(1191, null, {})).toMatchObject({ ok: true, data: { portrait: null } });
  });

  it("代理人詳情的驅動光碟評分：等級、分數、命中次數與有效詞條都讀得懂；命中次數跟每一片加起來一樣；星見雅是 S+；蒼角的 ER_Default 與可琳只有 type 都是沒有評分", async () => {
    const detailOf = async (id: number) => interpretWith((await record(`avatar/info?id_list[]=${id}&need_wiki=true`)).data, (data) => parseAgentDetail(data, id));
    const [ellen, miyabi, soukaku, corin] = await Promise.all([1191, 1091, 1131, 1071].map(detailOf));

    const agent = ellen.ok ? ellen.data.agent : null;
    expect(ellen.ok && ellen.data.unknown).toEqual([]);
    expect(agent?.rating).toMatchObject({ grade: { rank: expect.stringMatching(/^[SAB]$/) }, score: expect.any(Number), effective: ["暴擊率", "暴擊傷害", "攻擊力百分比"] });
    expect(agent?.rating?.hits).toBe(agent?.discs.reduce((sum, disc) => sum + disc.hits, 0));
    expect(miyabi.ok && miyabi.data.agent?.rating?.grade).toEqual({ rank: "S", plus: true, crown: false });
    expect(soukaku.ok && soukaku.data.agent?.rating).toBeNull();
    expect(soukaku.ok && soukaku.data.unknown).toEqual([]);
    expect(corin.ok && corin.data.agent?.rating).toBeNull();
  });
});

describe("假的每日簽到（luna/zzz/os）", () => {
  it("info 與 home 讀得懂；簽到後 info 變成已簽、再簽一次是今天已簽過；獎勵圖是佔位圖", async () => {
    const cookie = { Cookie: "ltoken_v2=t; ltuid_v2=77" };
    const info = async () => interpretWith((await mockRequest(handle, "/event/luna/zzz/os/info?lang=zh-tw&act_id=e202406031448091", { headers: cookie })).data, parseCheckinInfo);
    const sign = async () => interpretSign((await mockRequest(handle, "/event/luna/zzz/os/sign", { method: "POST", body: "{}", headers: cookie })).data);
    const home = interpretWith((await mockRequest(handle, "/event/luna/zzz/os/home?lang=zh-tw&act_id=e202406031448091")).data, parseCheckinHome);

    expect(await info()).toEqual({ ok: true, data: { isSigned: false, totalSignDay: 13 } });
    expect(await sign()).toMatchObject({ result: "success" });
    expect(await info()).toEqual({ ok: true, data: { isSigned: true, totalSignDay: 14 } });
    expect(await sign()).toMatchObject({ result: "already" });
    expect(home.ok && home.data.missing).toEqual([]);
    expect(home.ok && home.data.awards).toHaveLength(28);
    expect(await imageOf(home.ok ? home.data.awards[0].icon : null)).toBeDefined();
  });
});

describe("假的兌換碼與社群清單", () => {
  it("社群清單 game=nap 讀得懂；hkrpg 的不回應（交給星穹鐵道的假服務）", async () => {
    const list = await mockRequest(handle, "/codes?game=nap");

    expect(parseActiveCodes(list.data)?.map((code) => code.code)).toContain("GIFTZZZ2026");
    expect((await mockRequest(handle, "/codes?game=hkrpg")).handled).toBe(false);
  });

  it("GIFT 開頭成功、同一個 UID 再兌換是已兌換（冷卻 5 秒內是太頻繁）", async () => {
    const send = (code: string, uid: string) => mockRequest(handle, "/common/apicdkey/api/webExchangeCdkeyRisk", { method: "POST", body: JSON.stringify({ cdkey: code, uid, game_biz: "nap_global" }), headers: COOKIE });

    expect(redeemVerdict(interpretRedeem((await send("GIFTZZZ2026", "1700000091")).data))).toMatchObject({ kind: "success" });
    expect(redeemVerdict(interpretRedeem((await send("GIFTZZZ2026", "1700000091")).data))).toMatchObject({ kind: "cooldown" });
  });
});
