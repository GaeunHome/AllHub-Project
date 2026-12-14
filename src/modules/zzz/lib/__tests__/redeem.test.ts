import { describe, expect, it } from "vitest";
import { parseActiveCodes } from "../codes";
import { interpretRedeem, normalizeRedeemCode, redeemCookieProblem, redeemVerdict } from "../redeem";

// 錯誤代碼依 genshin.py 的 redeem_code 與 errors.py 還沒用真實帳號驗證
describe("normalizeRedeemCode：複製來的兌換碼", () => {
  it("去掉空白、全形換半形、轉大寫；4–20 個英數字才收", () => {
    expect(normalizeRedeemCode(" zzz ｇｉｆｔ ")).toEqual({ ok: true, code: "ZZZGIFT" });
    expect(normalizeRedeemCode("OMEGA")).toEqual({ ok: true, code: "OMEGA" });
    expect(normalizeRedeemCode("")).toMatchObject({ ok: false });
    expect(normalizeRedeemCode("繩匠")).toMatchObject({ ok: false, error: expect.stringContaining("4–20") });
  });
});

describe("redeemCookieProblem：兌換要 cookie_token_v2 加帳號 id", () => {
  it("缺的只列欄位名稱；都有時是 null", () => {
    expect(redeemCookieProblem("ltoken_v2=t; ltuid_v2=1")).toContain("cookie_token_v2");
    expect(redeemCookieProblem("ltoken_v2=t; cookie_token_v2=c; account_id_v2=1")).toBeNull();
  });
});

describe("interpretRedeem 與 redeemVerdict：兌換的結果", () => {
  const outcome = (retcode: number) => interpretRedeem({ retcode, message: "english", data: null });

  it("成功；已兌換、過期、無效是答案不會變的（記下來不再送）", () => {
    expect(redeemVerdict(interpretRedeem({ retcode: 0, message: "OK", data: {} }))).toEqual({ kind: "success", settled: true });
    expect(redeemVerdict(outcome(-2017))).toEqual({ kind: "already", settled: true });
    expect(redeemVerdict(outcome(-2001))).toEqual({ kind: "expired", settled: true });
    expect(redeemVerdict(outcome(-2003))).toEqual({ kind: "invalid", settled: true });
  });

  it("還沒開放、等級不足、太頻繁、冷卻、要求驗證與 cookie 失效_明天再試", () => {
    expect(redeemVerdict(outcome(-2014))).toMatchObject({ kind: "inactive", settled: false });
    expect(redeemVerdict(outcome(-2021))).toMatchObject({ kind: "level", settled: false });
    expect(redeemVerdict(outcome(-110))).toMatchObject({ kind: "rate_limit", settled: false });
    expect(redeemVerdict(outcome(-2016))).toMatchObject({ kind: "cooldown", settled: false });
    expect(redeemVerdict(outcome(10035))).toMatchObject({ kind: "risk", settled: false });
    expect(redeemVerdict(outcome(-1071))).toMatchObject({ kind: "cookie", settled: false });
  });

  it("要求驗證時請使用者到絕區零的官方兌換頁；訊息不帶英文原文", () => {
    expect(outcome(10035).message).toContain("zenless.hoyoverse.com");
    expect(outcome(-2021).message).toContain("繩網等級");
    expect(outcome(-2003).message).not.toContain("english");
  });
});

describe("parseActiveCodes：社群整理的兌換碼清單（hoyo-codes 的 game=nap）", () => {
  it("新加入的在前、去掉重複與格式不對的；獎勵的換行變成空白", () => {
    const json = {
      codes: [
        { id: 1, code: "ZZZOLD", rewards: "Polychrome x50", status: "OK" },
        { id: 3, code: "zzznew", rewards: "Polychrome x60\nDenny x10000" },
        { id: 2, code: "ZZZOLD", rewards: null },
        { id: 4, code: "壞的", rewards: null },
        { id: 5, code: "ZZZOFF", status: "EXPIRED" },
      ],
    };

    expect(parseActiveCodes(json)).toEqual([
      { code: "ZZZNEW", rewards: "Polychrome x60 Denny x10000" },
      { code: "ZZZOLD", rewards: "Polychrome x50" },
    ]);
    expect(parseActiveCodes({ nope: true })).toBeNull();
  });
});
