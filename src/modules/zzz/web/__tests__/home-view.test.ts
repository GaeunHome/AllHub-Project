import { describe, expect, it } from "vitest";
import { accountView, zzzNote } from "../../dev/fixtures";
import { accountNotice } from "../home-view";

const fetched = (battery: number, max = 240) => ({ ok: true as const, note: zzzNote({ battery, batteryMax: max }), fetchedAt: new Date(), cookieInvalid: false as const });

describe("accountNotice：首頁「今天要注意」的絕區零", () => {
  it("cookie 失效_優先說這件（便箋讀不到）", () => {
    expect(accountNotice(accountView(), { ok: false, message: "cookie 已失效", loginExpired: false, cookieInvalid: true })).toEqual({ tone: "danger", title: "HoYoLAB cookie 已失效", detail: "繩匠" });
  });

  it("電量到了門檻（預設上限減 20）_提醒；還沒到_不提醒", () => {
    expect(accountNotice(accountView(), fetched(220))).toEqual({ tone: "warning", title: "電量快滿了", detail: "繩匠 220/240" });
    expect(accountNotice(accountView(), fetched(219))).toBeNull();
  });

  it("照帳號設的門檻", () => {
    expect(accountNotice(accountView({ batteryAlertThreshold: 150 }), fetched(150))).toMatchObject({ title: "電量快滿了" });
    expect(accountNotice(accountView({ batteryAlertThreshold: 300 }), fetched(240))).toBeNull();
  });

  it("讀不到電量上限、帳號設了門檻_照樣提醒，上限寫「—」不寫 null", () => {
    const result = { ...fetched(200), note: zzzNote({ battery: 200, batteryMax: null }) };

    expect(accountNotice(accountView({ batteryAlertThreshold: 150 }), result)).toEqual({ tone: "warning", title: "電量快滿了", detail: "繩匠 200/—" });
  });

  it("其他讀不到的原因（HoYoLAB 出錯、登入過期正在換新）_不在首頁提醒", () => {
    expect(accountNotice(accountView(), { ok: false, message: "查詢太頻繁", loginExpired: false, cookieInvalid: false })).toBeNull();
    expect(accountNotice(accountView(), { ok: false, message: "正在自動換新", loginExpired: true, cookieInvalid: false })).toBeNull();
  });
});
