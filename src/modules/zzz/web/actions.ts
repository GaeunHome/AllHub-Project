"use server";

import { requireModule } from "@/core/auth";
import { updateTags } from "@/core/cache";
import { externalAssetUrl } from "@/core/external-url";
import { runAction } from "@/core/action";
import { INVALID_FORM_MESSAGE, formId, formText } from "@/core/form";
import type { FormState } from "@/core/ui/form-message";
import { GEETEST_SCRIPT } from "../lib/geetest";
import type { CaptchaChallenge } from "../lib/passport";
import { removeAccount } from "../service/accounts";
import { zzzTags } from "../service/cache-tags";
import { linkAccount, type RoleChoice, type RoleSelection } from "../service/link";
import { loginAccount, type LoginFields } from "../service/login";

/**
 * 好幾個伺服器都有角色時 第一步回傳清單讓使用者選
 * 連結好了帶著剛連結的帳號 id 讓畫面導向它 還有要提醒的事
 */
export type LinkState = FormState & { roles?: RoleChoice[]; warning?: string; accountId?: number };

// 輸入與 HoYoLAB 的錯誤由 service 用結果回傳 丟出來的都是預期外的錯誤
const run = (action: string, work: () => Promise<FormState | string | void>) => runAction({ module: "zzz", action }, work);

// 逐個角色寫入 可能只完成一部分 所以在 finally 讓 tag 失效
// 表單送來的帳號 id 只決定操作哪一個

export async function linkAccountAction(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const { id: userId } = await requireModule("zzz");
  const cookie = formText(formData, "cookie").trim();
  if (!cookie) return { error: "請貼上 cookie" };
  // cookie 只留在瀏覽器的表單裡 第二步跟勾選的 UID 一起再送一次
  const selection: RoleSelection = formData.get("step") === "choose" ? formData.getAll("uid").map(String) : "ask";
  // service 回了清單或錯誤就是沒寫入 預期外的錯誤不知道寫了沒有
  let untouched = false;
  let roles: RoleChoice[] | undefined;
  // 帳號 id 來自 service 剛寫入的自己那一列 不是表單送來的
  let linked: Pick<LinkState, "warning" | "accountId"> | undefined;
  try {
    const state = await run("連結帳號", async () => {
      const result = await linkAccount(userId, cookie, selection);
      if ("roles" in result) {
        untouched = true;
        roles = result.roles;
        return;
      }
      if (!result.ok) {
        untouched = true;
        return { error: result.error };
      }
      linked = { accountId: result.accountId, ...(result.warning ? { warning: result.warning } : {}) };
      return result.message;
    });
    return roles ? { roles } : { ...state, ...linked };
  } finally {
    if (!untouched) updateTags(zzzTags.accounts);
  }
}

/**
 * 帳號密碼登入的下一步 captcha 是要解 Geetest verify 是要填 email 驗證碼
 * 好幾個伺服器都有角色時 cookie 跟清單一起回到瀏覽器 跟貼上的一樣用 linkAccountAction 選
 */
export type LoginState = LinkState & { captcha?: GeetestChallenge; verify?: string; cookie?: string };

/** script 是 Geetest 的程式 開發時改寫到假伺服器 */
export type GeetestChallenge = CaptchaChallenge & { script: string };

const optional = (formData: FormData, name: string) => {
  const value = formText(formData, name).trim();
  return value === "" ? {} : { [name]: value };
};

/** 帳號密碼只轉給 service 操作紀錄只寫動作名稱 */
export async function loginAccountAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { id: userId } = await requireModule("zzz");
  const fields: LoginFields = {
    account: formText(formData, "account"),
    password: formText(formData, "password"),
    deviceId: formText(formData, "deviceId"),
    ...optional(formData, "aigis"),
    ...optional(formData, "verify"),
    ...optional(formData, "code"),
  };
  let next: LoginState | undefined;
  let linked: Pick<LinkState, "warning" | "accountId"> | undefined;
  // service 回了下一步或錯誤就是沒寫入 預期外的錯誤不知道寫了沒有
  let untouched = false;
  try {
    const state = await run("用帳號密碼連結帳號", async () => {
      const result = await loginAccount(userId, fields);
      if ("step" in result) {
        untouched = true;
        if (result.step === "captcha") next = { captcha: { ...result.captcha, script: externalAssetUrl(GEETEST_SCRIPT) ?? GEETEST_SCRIPT } };
        else if (result.step === "email") next = { verify: result.verify };
        else next = { roles: result.roles, cookie: result.cookie };
        return;
      }
      if (!result.ok) {
        untouched = true;
        return { error: result.error };
      }
      linked = { accountId: result.accountId, ...(result.warning ? { warning: result.warning } : {}) };
      return result.message;
    });
    return next ?? { ...state, ...linked };
  } finally {
    if (!untouched) updateTags(zzzTags.accounts);
  }
}

/** 單一指令 service 只刪自己的 別人的 id 沒有效果 */
export async function removeAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("zzz");
  const id = formId(formData, "accountId");
  if (id === null) return { error: INVALID_FORM_MESSAGE };
  try {
    return await run("移除帳號", () => removeAccount(userId, id));
  } finally {
    updateTags(zzzTags.accounts);
  }
}
