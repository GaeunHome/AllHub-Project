"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { CopyButton } from "../ui/copy-button";
import { Dialog, useDialogForm } from "../ui/dialog";
import { FormMessage } from "../ui/form-message";
import { Icon, type UiIconName } from "../ui/icon";
import { useToast } from "../ui/toast";
import type { LinkFormState } from "./actions";

// 邀請連結與重設密碼連結共用 完整連結只在產生的那次回應裡 只留在這一頁的畫面上

/** 剛產生的連結 */
export type CreatedLink = { link: string; message?: string };

type LinkAction = (previous: LinkFormState, formData: FormData) => Promise<LinkFormState>;

type Ref<T> = { current: T };

/**
 * 上一次的結果不送回伺服器 完整連結只在產生的回應裡出現一次
 * 連結交給畫面另外記 表單的狀態不留 失敗時上一條也還在
 */
export function submitLink(action: LinkAction, onCreated: (created: CreatedLink) => void) {
  return async (_previous: LinkFormState, formData: FormData): Promise<LinkFormState> => {
    const result = await action({}, formData);
    if (!result.link) return result;
    onCreated({ link: result.link, message: result.message });
    return { message: result.message };
  };
}

/** 關掉產生結果的視窗時提示一次 再看一次後關掉或頁面藏起來時跟著關掉都不再提示 */
export function announceOnce(announced: Ref<string | undefined>, link: string | undefined, notify: () => void) {
  if (!link || announced.current === link) return;
  announced.current = link;
  notify();
}

type ForgetParts = {
  announced: Ref<string | undefined>;
  shownLink: Ref<string | undefined>;
  setCreated: (created: null) => void;
  setLinkOpen: (open: false) => void;
};

/** Activity 藏起頁面時的清除函式 連結只在這一頁看得到 回來就沒了 視窗跟著關掉也不提示 */
export function forgetCreated({ announced, shownLink, setCreated, setLinkOpen }: ForgetParts) {
  return () => {
    announced.current = shownLink.current;
    setCreated(null);
    setLinkOpen(false);
  };
}

/**
 * 表單送出後另一個視窗跳出連結 關掉後提示 closedMessage 旁邊的再看一次可以再打開
 * closeForm 是填表單那個視窗的關閉
 */
export function useCreatedLink(action: LinkAction, closeForm: () => void, closedMessage: string) {
  const toast = useToast();
  const [created, setCreated] = useState<CreatedLink | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const linkDialogId = useId();
  const reopenRef = useRef<HTMLButtonElement>(null);
  const announced = useRef<string | undefined>(undefined);
  const shownLink = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    shownLink.current = created?.link;
  }, [created]);
  useLayoutEffect(() => forgetCreated({ announced, shownLink, setCreated, setLinkOpen }), []);
  const form = useDialogForm(
    submitLink(action, (next) => {
      setCreated(next);
      setLinkOpen(true);
    }),
    closeForm,
  );
  return {
    form,
    created,
    reopenProps: {
      ref: reopenRef,
      type: "button" as const,
      "aria-haspopup": "dialog" as const,
      "aria-expanded": linkOpen,
      "aria-controls": linkDialogId,
      onClick: () => setLinkOpen(true),
    },
    dialogProps: {
      id: linkDialogId,
      created,
      open: linkOpen,
      onClose: () => {
        setLinkOpen(false);
        reopenRef.current?.focus();
        announceOnce(announced, created?.link, () => toast.success(closedMessage));
      },
    },
  };
}

export type CreatedLinkDialogProps = { id: string; created: CreatedLink | null; open: boolean; onClose: () => void };

/** 兩種連結不同的地方 footnote 是最後一行的提醒 */
export type LinkCopy = { title: string; icon: UiIconName; label: string; footnote: string };

/**
 * 產生好的連結 內容跟視窗一起出現 放 live region 來不及念
 * 改用 aria-describedby 跟標題一起念
 */
export function CreatedLinkDialog({ id, created, open, onClose, copy }: CreatedLinkDialogProps & { copy: LinkCopy }) {
  return (
    <Dialog id={id} open={open && created !== null} onClose={onClose} title={copy.title} icon={<Icon name={copy.icon} />} size="lg" describedBy={`${id}-summary ${id}-warning`}>
      {created?.message && (
        <FormMessage tone="success" id={`${id}-summary`} live={false}>
          {created.message}
        </FormMessage>
      )}
      {created && <LinkNotice link={created.link} warningId={`${id}-warning`} label={copy.label} footnote={copy.footnote} />}
    </Dialog>
  );
}

/** warningId 讓視窗的 aria-describedby 指向提醒 */
function LinkNotice({ link, warningId, label, footnote }: { link: string; warningId: string; label: string; footnote: string }) {
  return (
    <div className="notice">
      <Icon name="link" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p id={warningId} className="font-semibold">
          只在這一頁看得到，重新整理或離開就沒了
        </p>
        {/* 網址很長 單行輸入框會截掉 改用唯讀多行欄位才看得完整
            不支援 field-sizing 的瀏覽器至少三行 */}
        <textarea
          readOnly
          value={link}
          rows={3}
          aria-label={label}
          data-autofocus
          onFocus={(event) => event.currentTarget.select()}
          className="input field-sizing-content resize-none font-mono text-sm break-all"
        />
        <div className="button-row">
          <CopyButton text={link} label="複製連結" className="btn-primary" />
        </div>
        <p>{footnote}</p>
      </div>
    </div>
  );
}
