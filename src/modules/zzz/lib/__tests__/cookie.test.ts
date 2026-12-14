import { describe, expect, it } from "vitest";
import { canRefresh, loginCookie, missingKeysWarning, parseHoyolabCookie, refreshPartsOf, requestCookie, withAccountIds, withTokens } from "../cookie";

describe("parseHoyolabCookie：只留需要的鍵", () => {
  it("其他追蹤用的 cookie 丟掉，只留 HoYoLAB 介面要用的", () => {
    const result = parseHoyolabCookie("_ga=GA1.2.3; ltoken_v2=v2_abc; ltuid_v2=123456; mi18nLang=zh-tw; ltmid_v2=mid_x; _gid=xyz");

    expect(result).toEqual({
      ok: true,
      cookie: "ltoken_v2=v2_abc; ltuid_v2=123456; ltmid_v2=mid_x",
      ltuid: "123456",
      missing: ["cookie_token_v2", "account_id_v2", "account_mid_v2"],
    });
  });

  it("值裡有等號_照原樣保留；夾著空白與換行_照樣解析", () => {
    expect(parseHoyolabCookie("ltoken_v2=v2_a=b==; ltuid_v2=1")).toMatchObject({ ok: true, cookie: "ltoken_v2=v2_a=b==; ltuid_v2=1" });
    expect(parseHoyolabCookie("  ltoken_v2 = v2_abc ;\n ltuid_v2=42 ;  ")).toMatchObject({ ok: true, ltuid: "42" });
  });

  it.each([
    ["換行分隔", "ltoken_v2=v2_abc\nltuid_v2=42\nltmid_v2=mid_x"],
    ["tab 分隔", "ltoken_v2=v2_abc\tltuid_v2=42\tltmid_v2=mid_x"],
    ["Windows 換行", "ltoken_v2=v2_abc\r\nltuid_v2=42\r\nltmid_v2=mid_x"],
  ])("%s_可以解析", (_name, input) => {
    expect(parseHoyolabCookie(input)).toMatchObject({ ok: true, cookie: "ltoken_v2=v2_abc; ltuid_v2=42; ltmid_v2=mid_x" });
  });

  it("少了必要的鍵或值是空的_每個都列出來，當作沒貼", () => {
    const missingBoth = parseHoyolabCookie("ltmid_v2=mid_x");
    const blank = parseHoyolabCookie("ltoken_v2=; ltuid_v2=1");

    expect(!missingBoth.ok && missingBoth.error).toContain("ltoken_v2、ltuid_v2");
    expect(!blank.ok && blank.error).toContain("ltoken_v2");
  });

  it.each([
    ["值中間有空白", "ltoken_v2=v2 abc; ltuid_v2=42"],
    ["值含控制字元", "ltoken_v2=v2_\u0001abc; ltuid_v2=42"],
    ["值含雙引號", 'ltoken_v2=v2_"abc; ltuid_v2=42'],
    ["值含中文", "ltoken_v2=v2_金鑰abc; ltuid_v2=42"],
  ])("%s_拒絕_錯誤訊息不含原值", (_name, input) => {
    const result = parseHoyolabCookie(input);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("ltoken_v2");
    expect(!result.ok && result.error).not.toContain("abc");
  });

  it("值被換行切斷（多出沒有等號的片段）_拒絕_錯誤訊息不含片段", () => {
    const result = parseHoyolabCookie("ltoken_v2=v2_abc\nsecretTail; ltuid_v2=42");

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).not.toContain("secretTail");
  });

  it("六個都貼了_沒有缺少的", () => {
    const full = "ltoken_v2=v2_abc; ltuid_v2=42; ltmid_v2=m; cookie_token_v2=v2_ct; account_id_v2=42; account_mid_v2=m";

    expect(parseHoyolabCookie(full)).toMatchObject({ ok: true, missing: [] });
  });
});

describe("missingKeysWarning：連結結果的提醒，寫出少了哪些欄位、哪些功能可能不能用", () => {
  it("少了 ltmid_v2_戰績可能讀不到（v2 的 ltoken 要跟 ltmid_v2 一起送）", () => {
    const warning = missingKeysWarning(["ltmid_v2"]);

    expect(warning).toContain("ltmid_v2");
    expect(warning).toContain("戰績");
    expect(warning).not.toContain("兌換碼");
  });

  it("少了 cookie_token_v2_兌換碼不能用（這個補不出來）", () => {
    const warning = missingKeysWarning(["cookie_token_v2"]);

    expect(warning).toContain("cookie_token_v2");
    expect(warning).toContain("兌換碼");
    expect(warning).not.toContain("戰績");
  });

  it("少了好幾個_每個欄位都列出來，功能不重複；都貼了_不提醒", () => {
    const warning = missingKeysWarning(["ltmid_v2", "cookie_token_v2", "account_id_v2", "account_mid_v2"])!;

    for (const key of ["ltmid_v2", "cookie_token_v2", "account_id_v2", "account_mid_v2"]) expect(warning).toContain(key);
    expect(warning.match(/兌換碼/g)).toHaveLength(1);
    expect(missingKeysWarning([])).toBeNull();
  });
});

describe("withAccountIds：兌換這類介面沒貼 account_ 開頭的欄位時，用同一個帳號的 lt 值補上", () => {
  const pairs = (cookie: string) => cookie.split(/;\s*/).sort();

  it("沒貼 account_id_v2、account_mid_v2_用 ltuid_v2、ltmid_v2 的值補上；已經貼了的不覆蓋", () => {
    expect(pairs(withAccountIds("ltoken_v2=v2_t; ltuid_v2=42; ltmid_v2=mid_x"))).toEqual(["account_id_v2=42", "account_mid_v2=mid_x", "ltmid_v2=mid_x", "ltoken_v2=v2_t", "ltuid_v2=42"]);
    const full = "ltoken_v2=v2_t; ltuid_v2=42; ltmid_v2=mid_x; account_id_v2=7; account_mid_v2=mid_y";
    expect(pairs(withAccountIds(full))).toEqual(pairs(full));
  });
});

// 使用者要的 盡可能保存 cookie 用帳號密碼登入時多存 stoken 失效時拿它換新
describe("stoken：用帳號密碼登入時多存的換新憑證", () => {
  const LOGGED_IN = loginCookie({ aid: "123456", mid: "mid_x", stoken: "v2_stoken", ltoken: "v2_lt", cookieToken: "v2_ct" });

  it("登入拿到的組成跟貼上的一樣的六個鍵，加上 stoken（帳號 id 與 mid 各填 lt 與 account 兩個）", () => {
    expect(LOGGED_IN).toBe("ltoken_v2=v2_lt; ltuid_v2=123456; ltmid_v2=mid_x; account_id_v2=123456; account_mid_v2=mid_x; cookie_token_v2=v2_ct; stoken=v2_stoken");
  });

  it("送給一般 HoYoLAB 介面的 cookie 拿掉 stoken，只有換新時才送出", () => {
    expect(requestCookie(LOGGED_IN)).toBe("ltoken_v2=v2_lt; ltuid_v2=123456; ltmid_v2=mid_x; account_id_v2=123456; account_mid_v2=mid_x; cookie_token_v2=v2_ct");
  });

  it("有 stoken 與 ltmid_v2 才能換新；貼上的 cookie 通常沒有 stoken", () => {
    expect(canRefresh(LOGGED_IN)).toBe(true);
    expect(refreshPartsOf(LOGGED_IN)).toEqual({ stoken: "v2_stoken", mid: "mid_x" });
    expect(canRefresh("ltoken_v2=v2_lt; ltuid_v2=1; ltmid_v2=m")).toBe(false);
    expect(refreshPartsOf("ltoken_v2=v2_lt; ltuid_v2=1; stoken=v2_s")).toBeNull();
  });

  it("換新後只換掉 ltoken_v2 與 cookie_token_v2，其他鍵與 stoken 不動", () => {
    expect(withTokens(LOGGED_IN, { ltoken: "v2_new_lt", cookieToken: "v2_new_ct" })).toBe(
      "ltoken_v2=v2_new_lt; ltuid_v2=123456; ltmid_v2=mid_x; account_id_v2=123456; account_mid_v2=mid_x; cookie_token_v2=v2_new_ct; stoken=v2_stoken",
    );
  });
});
