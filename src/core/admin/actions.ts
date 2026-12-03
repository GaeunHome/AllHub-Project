"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { runAction } from "../action";
import { announcementTags } from "../announcements/cache-tags";
import { parseAnnouncement } from "../announcements/rules";
import { createAnnouncement, deleteAnnouncement, updateAnnouncement } from "../announcements/service";
import { audit, auditActor } from "../audit";
import { requireOwner } from "../auth";
import { authTags } from "../auth/cache-tags";
import { createInvite, revokeInvite } from "../auth/invites";
import { INVITE_DAY_OPTIONS, INVITE_USE_OPTIONS } from "../auth/invite-rules";
import { updateTags, type CacheTag } from "../cache";
import { INVALID_FORM_MESSAGE, actionErrorMessage, formFlag, formId, formText, formUuid } from "../form";
import { MODULE_ID_PATTERN } from "../ids";
import { formatTaipeiHourMinute } from "../time";
import type { FormState } from "../ui/form-message";
import { deleteUser, issuePasswordReset, setModuleAccess, setUserDisabled, unlockUser, usernameOf } from "./service";

/** 資料庫只存雜湊 link 只在建立當下的回應裡 重新整理就拿不回來 */
export type InviteFormState = FormState & { link?: string };

/** 重設密碼連結不存資料庫 跟邀請一樣只在這次回應裡 */
export type ResetLinkFormState = FormState & { link?: string };

const USER_GONE = "找不到這個帳號，可能已經被刪除";

/**
 * 有寫入才讓快取失效 沒寫入表示那一筆已經不在了
 * 沒有 tag 可以失效 refresh 重新算繪 畫面上的那一列才會拿掉
 */
function afterWrite(wrote: boolean, { tags, done, gone }: { tags: CacheTag[]; done?: string; gone: string }): FormState | string | void {
  if (!wrote) {
    refresh();
    return { error: gone };
  }
  updateTags(...tags);
  return done;
}

/** Server Action 可以被直接 POST 不能相信下拉選單 值要剛好是其中一個選項 */
function optionOf(options: readonly number[], raw: string): number | null {
  const value = Number(raw);
  return raw !== "" && options.includes(value) ? value : null;
}

/** Next 已確認 Origin 跟 Host 相同 站長在哪個網址建立邀請就給哪個網址 */
async function siteOrigin(): Promise<string> {
  const request = await headers();
  const origin = request.get("origin");
  if (origin) return origin;
  return `${request.get("x-forwarded-proto") ?? "https"}://${request.get("x-forwarded-host") ?? request.get("host")}`;
}

const ANNOUNCEMENT_GONE = "找不到這則公告，請重新整理頁面";

const announcementFields = (formData: FormData) => ({
  kind: formText(formData, "kind"),
  title: formText(formData, "title"),
  body: formText(formData, "body"),
  startsAt: formText(formData, "startsAt"),
  endsAt: formText(formData, "endsAt"),
  pinned: formText(formData, "pinned"),
});

export async function createAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireOwner();
  const parsed = parseAnnouncement(announcementFields(formData));
  if (!parsed.ok) return { error: parsed.error };
  return runAction({ module: "admin", action: "發布公告", target: parsed.value.title }, async () => {
    await createAnnouncement(parsed.value);
    updateTags(announcementTags.announcements);
    return "已發布公告";
  });
}

export async function updateAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireOwner();
  const id = formId(formData, "id");
  if (id === null) return { error: INVALID_FORM_MESSAGE };
  const parsed = parseAnnouncement(announcementFields(formData));
  if (!parsed.ok) return { error: parsed.error };
  return runAction({ module: "admin", action: "修改公告", target: parsed.value.title }, async () => {
    return afterWrite(await updateAnnouncement(id, parsed.value), { tags: [announcementTags.announcements], done: "已儲存公告", gone: ANNOUNCEMENT_GONE });
  });
}

export async function deleteAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireOwner();
  const id = formId(formData, "id");
  if (id === null) return { error: INVALID_FORM_MESSAGE };
  return runAction({ module: "admin", action: "刪除公告", target: `公告 #${id}` }, async () => {
    return afterWrite(await deleteAnnouncement(id), { tags: [announcementTags.announcements], gone: ANNOUNCEMENT_GONE });
  });
}

export async function createInviteAction(_prev: InviteFormState, formData: FormData): Promise<InviteFormState> {
  const owner = await requireOwner();
  const days = optionOf(INVITE_DAY_OPTIONS, formText(formData, "days"));
  const maxUses = optionOf(INVITE_USE_OPTIONS, formText(formData, "uses"));
  if (days === null || maxUses === null) return { error: INVALID_FORM_MESSAGE };
  // core 不能 import 模組清單 清單由表單帶回來 這裡只檢查格式 只有站長送得到這裡
  const allModules = formData.getAll("allModules").map(String).filter((id) => MODULE_ID_PATTERN.test(id));
  const allowed = new Set(formData.getAll("modules").map(String));
  if (!allModules.some((id) => allowed.has(id))) return { error: "至少選一個要開放的功能" };
  const deniedModules = allModules.filter((id) => !allowed.has(id));

  // 回傳多了 link 所以不套 runAction log 一樣只記錯誤種類 不印邀請碼
  try {
    const { token } = await createInvite({ createdBy: owner.id, days, maxUses, note: formText(formData, "note"), deniedModules });
    updateTags(authTags.invites);
    audit(await auditActor(), { module: "admin", action: "建立邀請連結", detail: `${days} 天 ${maxUses} 次，不開放：${deniedModules.join("、") || "無"}` });
    return {
      message: `已建立邀請連結：${days} 天內可以註冊 ${maxUses} 個帳號。`,
      link: `${await siteOrigin()}/register?code=${token}`,
    };
  } catch (error) {
    return { error: actionErrorMessage({ module: "admin", action: "建立邀請連結" }, error) };
  }
}

export async function revokeInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireOwner();
  const id = formId(formData, "inviteId");
  if (id === null) return { error: INVALID_FORM_MESSAGE };
  return runAction({ module: "admin", action: "撤銷邀請", target: `邀請 #${id}` }, async () => {
    return afterWrite(await revokeInvite(id), { tags: [authTags.invites], gone: "這個邀請已經撤銷或不存在" });
  });
}

export async function setUserDisabledAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const owner = await requireOwner();
  const userId = formUuid(formData, "userId");
  const disabled = formFlag(formData, "disabled");
  if (userId === null || disabled === null) return { error: INVALID_FORM_MESSAGE };
  return runAction({ module: "admin", action: disabled ? "停用帳號" : "恢復帳號", target: await usernameOf(userId) }, async () => {
    return afterWrite(await setUserDisabled(owner.id, userId, disabled), { tags: [authTags.users], gone: USER_GONE });
  });
}

export async function deleteUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const owner = await requireOwner();
  const userId = formUuid(formData, "userId");
  if (userId === null) return { error: INVALID_FORM_MESSAGE };
  return runAction({ module: "admin", action: "刪除帳號", target: await usernameOf(userId) }, async () => {
    // 他建立的邀請跟著外鍵刪掉 所以邀請也要失效
    return afterWrite(await deleteUser(owner.id, userId), { tags: [authTags.users, authTags.invites], gone: USER_GONE });
  });
}

export async function unlockUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireOwner();
  const userId = formUuid(formData, "userId");
  if (userId === null) return { error: INVALID_FORM_MESSAGE };
  return runAction({ module: "admin", action: "解除鎖定", target: await usernameOf(userId) }, async () => {
    return afterWrite(await unlockUser(userId), { tags: [authTags.users], gone: USER_GONE });
  });
}

export async function createResetLinkAction(_prev: ResetLinkFormState, formData: FormData): Promise<ResetLinkFormState> {
  const owner = await requireOwner();
  const userId = formUuid(formData, "userId");
  if (userId === null) return { error: INVALID_FORM_MESSAGE };
  const scope = { module: "admin", action: "產生重設密碼連結" };
  const actor = await auditActor();

  // 回傳多了 link 所以不套 runAction log 一樣只記錯誤種類 不印連結
  try {
    const issued = await issuePasswordReset(owner.id, userId);
    if (!issued) {
      refresh();
      return { error: USER_GONE };
    }
    audit(actor, { ...scope, target: issued.username });
    return {
      message: `已產生「${issued.username}」的重設密碼連結，${formatTaipeiHourMinute(issued.expiresAt)} 前有效，用過一次就失效。`,
      link: `${await siteOrigin()}/reset-password?token=${issued.token}`,
    };
  } catch (error) {
    audit(actor, { ...scope, outcome: "failure", target: await usernameOf(userId) });
    return { error: actionErrorMessage(scope, error) };
  }
}

export async function setModuleAccessAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireOwner();
  const userId = formUuid(formData, "userId");
  const moduleId = formText(formData, "moduleId");
  const allowed = formFlag(formData, "allowed");
  // core 不能 import 模組清單 這裡只檢查格式 寫錯的 id 也不會對應到任何模組
  if (userId === null || !MODULE_ID_PATTERN.test(moduleId) || allowed === null) return { error: INVALID_FORM_MESSAGE };
  return runAction({ module: "admin", action: allowed ? "開放模組" : "關閉模組", target: await usernameOf(userId), detail: moduleId }, async () => {
    const found = await setModuleAccess(userId, moduleId, allowed);
    // 權限每次都讀最新 沒有快取可以失效 只要重新算繪面板與使用者表格
    refresh();
    return found ? undefined : { error: USER_GONE };
  });
}
