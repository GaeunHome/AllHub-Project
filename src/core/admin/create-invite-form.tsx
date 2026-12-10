"use client";

import { INVITE_DAY_OPTIONS, INVITE_NOTE_MAX_LENGTH, INVITE_USE_OPTIONS } from "../auth/invite-rules";
import type { ModuleInfo } from "../module";
import { Dialog, useDialog } from "../ui/dialog";
import { FormButtons } from "../ui/form-buttons";
import { FormFeedback } from "../ui/form-message";
import { Icon } from "../ui/icon";
import { createInviteAction } from "./actions";
import { CreatedLinkDialog, submitLink, useCreatedLink, type CreatedLink, type CreatedLinkDialogProps, type LinkCopy } from "./created-link";

// legend 預設壓在 fieldset 邊框上又不吃 gap 浮動後才跟一般標籤一樣排
const LEGEND_CLASS = "field-label float-left";

/** 關掉視窗後提示一次 連結還能再看一次 */
const CLOSED_MESSAGE = "已建立邀請連結，可以在清單裡撤銷";

const INVITE_LINK_COPY: LinkCopy = { title: "邀請連結已建立", icon: "link", label: "邀請連結", footnote: "請用私訊傳給對方，不要貼在公開的地方。" };

/** 資料庫只存雜湊 完整連結只在建立的回應裡出現一次 */
export function submitInvite(onCreated: (created: CreatedLink) => void) {
  return submitLink(createInviteAction, onCreated);
}

/**
 * 管理頁頁首的按鈕打開視窗填表單 清單在下面的邀請連結卡片
 * 建立好了自動跳出連結 關掉後還能再看一次
 */
export function CreateInvite({ modules }: { modules: Pick<ModuleInfo, "id" | "name" | "icon" | "accent">[] }) {
  const form = useDialog();
  const link = useCreatedLink(createInviteAction, form.close, CLOSED_MESSAGE);
  const { state, pending, formProps } = link.form;

  return (
    <>
      <div className="button-row">
        {link.created && (
          <button {...link.reopenProps} className="btn-secondary">
            <Icon name="link" className="size-4" />
            再看一次連結
          </button>
        )}
        <button {...form.triggerProps} className="btn-primary">
          <Icon name="plus" className="size-4" />
          建立邀請連結
        </button>
      </div>
      <Dialog {...form.dialogProps} title="建立邀請連結" icon={<Icon name="link" />}>
        <form {...formProps} className="stack">
          <InviteFields modules={modules} />
          <FormFeedback state={state} />
          <FormButtons pending={pending} onCancel={form.close} label="建立邀請連結" pendingLabel="建立中…" icon="plus" />
        </form>
      </Dialog>
      <InviteLinkDialog {...link.dialogProps} />
    </>
  );
}

/** 開放的功能一個都沒預設 要先決定才產生連結 之後要加再到那個人的面板打開 */
function InviteFields({ modules }: { modules: Pick<ModuleInfo, "id" | "name" | "icon" | "accent">[] }) {
  return (
    <>
      <fieldset className="field min-w-0">
        <legend className={LEGEND_CLASS}>期限</legend>
        <div className="grid grid-cols-3 gap-2">
          {INVITE_DAY_OPTIONS.map((days) => (
            <label key={days} className="choice-card justify-center">
              <input type="radio" name="days" value={days} defaultChecked={days === 7} data-autofocus={days === 7 || undefined} className="size-4 shrink-0" />
              {days} 天
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field min-w-0">
        <legend className={LEGEND_CLASS}>可以註冊幾個帳號</legend>
        <div className="grid grid-cols-3 gap-2">
          {INVITE_USE_OPTIONS.map((uses) => (
            <label key={uses} className="choice-card justify-center">
              <input type="radio" name="uses" value={uses} defaultChecked={uses === 1} className="size-4 shrink-0" />
              {uses} 次
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field min-w-0">
        <legend className={LEGEND_CLASS}>開放哪些功能</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {modules.map((module) => (
            <label key={module.id} data-accent={module.accent} className="choice-card">
              <input type="hidden" name="allModules" value={module.id} />
              <input type="checkbox" name="modules" value={module.id} className="size-4 shrink-0" />
              <Icon src={module.icon} className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 break-words">{module.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span className="field-label">備註（選填，只有你看得到）</span>
        <input name="note" maxLength={INVITE_NOTE_MAX_LENGTH} placeholder="例如：給小明" className="input" />
      </label>
    </>
  );
}

export function InviteLinkDialog(props: CreatedLinkDialogProps) {
  return <CreatedLinkDialog {...props} copy={INVITE_LINK_COPY} />;
}
