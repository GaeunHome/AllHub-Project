"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { CopyButton } from "../ui/copy-button";
import { Dialog, useDialog, useDialogForm } from "../ui/dialog";
import { FormButtons } from "../ui/form-buttons";
import { FormFeedback, FormMessage } from "../ui/form-message";
import { Icon } from "../ui/icon";
import { useToast } from "../ui/toast";
import { createResetLinkAction, type ResetLinkFormState } from "./actions";
import { announceOnce, forgetCreated, type CreatedInvite } from "./create-invite-form";

/**
 * 跟邀請連結一樣 上一次的結果不送回伺服器
 * 連結交給畫面另外記 表單的狀態不留
 */
export function submitResetLink(onCreated: (created: CreatedInvite) => void) {
  return async (_previous: ResetLinkFormState, formData: FormData): Promise<ResetLinkFormState> => {
    const result = await createResetLinkAction({}, formData);
    if (!result.link) return result;
    onCreated({ link: result.link, message: result.message });
    return { message: result.message };
  };
}

/**
 * 管理頁面板裡的按鈕 先在視窗裡說明會發生什麼再產生
 * 產生後另一個視窗跳出連結 關掉後旁邊多一個再看一次 換人或換到別頁就忘掉
 */
export function ResetLinkButton({ userId, username, className }: { userId: string; username: string; className: string }) {
  const toast = useToast();
  const form = useDialog();
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const linkDialogId = useId();
  const reopenRef = useRef<HTMLButtonElement>(null);
  const announced = useRef<string | undefined>(undefined);
  const shownLink = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    shownLink.current = created?.link;
  }, [created]);
  useLayoutEffect(() => forgetCreated({ announced, shownLink, setCreated, setLinkOpen }), []);
  const { state, pending, formProps } = useDialogForm(
    submitResetLink((next) => {
      setCreated(next);
      setLinkOpen(true);
    }),
    form.close,
  );

  return (
    <>
      <button {...form.triggerProps} className={className}>
        <Icon name="key-round" className="size-4" />
        產生重設密碼連結
      </button>
      {created && (
        <button ref={reopenRef} type="button" aria-haspopup="dialog" aria-expanded={linkOpen} aria-controls={linkDialogId} onClick={() => setLinkOpen(true)} className={className}>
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
      <Dialog
        id={linkDialogId}
        open={linkOpen && created !== null}
        onClose={() => {
          setLinkOpen(false);
          reopenRef.current?.focus();
          announceOnce(announced, created?.link, () => toast.success(`已產生「${username}」的重設密碼連結`));
        }}
        title="重設密碼連結"
        icon={<Icon name="key-round" />}
        size="lg"
        describedBy={`${linkDialogId}-summary ${linkDialogId}-warning`}
      >
        {created?.message && (
          <FormMessage tone="success" id={`${linkDialogId}-summary`} live={false}>
            {created.message}
          </FormMessage>
        )}
        {created && <ResetLinkCreated link={created.link} warningId={`${linkDialogId}-warning`} />}
      </Dialog>
    </>
  );
}

/** 連結不存資料庫 完整的只在產生的這一頁看得到 */
function ResetLinkCreated({ link, warningId }: { link: string; warningId: string }) {
  return (
    <div className="notice">
      <Icon name="link" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p id={warningId} className="font-semibold">
          只在這一頁看得到，重新整理或離開就沒了
        </p>
        {/* 網址很長 單行輸入框會截掉 改用唯讀多行欄位才看得完整 */}
        <textarea
          readOnly
          value={link}
          rows={3}
          aria-label="重設密碼連結"
          data-autofocus
          onFocus={(event) => event.currentTarget.select()}
          className="input field-sizing-content resize-none font-mono text-sm break-all"
        />
        <div className="button-row">
          <CopyButton text={link} label="複製連結" className="btn-primary" />
        </div>
        <p>請用私訊傳給對方，不要貼在公開的地方。拿到連結的人就能改掉這個帳號的密碼。</p>
      </div>
    </div>
  );
}
