"use client";

import { Dialog, useDialog } from "../ui/dialog";
import { FormButtons } from "../ui/form-buttons";
import { FormFeedback } from "../ui/form-message";
import { Icon } from "../ui/icon";
import { createResetLinkAction } from "./actions";
import { CreatedLinkDialog, useCreatedLink, type LinkCopy } from "./created-link";

// 連結不存資料庫 完整的只在產生的這一頁看得到
const RESET_LINK_COPY: LinkCopy = {
  title: "重設密碼連結",
  icon: "key-round",
  label: "重設密碼連結",
  footnote: "請用私訊傳給對方，不要貼在公開的地方。拿到連結的人就能改掉這個帳號的密碼。",
};

/**
 * 管理頁面板裡的按鈕 先在視窗裡說明會發生什麼再產生
 * 產生後另一個視窗跳出連結 關掉後旁邊多一個再看一次 換人或換到別頁就忘掉
 */
export function ResetLinkButton({ userId, username, className }: { userId: string; username: string; className: string }) {
  const form = useDialog();
  const link = useCreatedLink(createResetLinkAction, form.close, `已產生「${username}」的重設密碼連結`);
  const { state, pending, formProps } = link.form;

  return (
    <>
      <button {...form.triggerProps} className={className}>
        <Icon name="key-round" className="size-4" />
        產生重設密碼連結
      </button>
      {link.created && (
        <button {...link.reopenProps} className={className}>
          <Icon name="link" className="size-4" />
          再看一次重設密碼連結
        </button>
      )}
      <Dialog {...form.dialogProps} title="產生重設密碼連結" icon={<Icon name="key-round" />}>
        <form {...formProps} className="stack">
          <input type="hidden" name="userId" value={userId} />
          <div className="notice">
            <Icon name="info" />
            <p>
              連結給 <strong className="break-all">{username}</strong> 自己設定新密碼，1 小時內有效、只能用一次。設好後他所有裝置都會登出，登入鎖定也會解除。
            </p>
          </div>
          <FormFeedback state={state} />
          <FormButtons pending={pending} onCancel={form.close} label="產生連結" pendingLabel="產生中…" icon="link" />
        </form>
      </Dialog>
      <CreatedLinkDialog {...link.dialogProps} copy={RESET_LINK_COPY} />
    </>
  );
}
