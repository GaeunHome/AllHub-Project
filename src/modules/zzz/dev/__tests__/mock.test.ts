import { describe, expect, it } from "vitest";
import { mockRequest } from "@/dev/mock-request";
import { interpretAppLogin, interpretEmailVerify, interpretTokens, verifyTicketOf, aigisHeader } from "../../lib/passport";
import { interpretWith, parseGameRoles, parseIndex } from "../../lib/responses";
import { serverLabel } from "../../lib/roles";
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
