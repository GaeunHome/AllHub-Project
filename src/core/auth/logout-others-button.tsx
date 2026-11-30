"use client";

import { useEffect, useId, useState } from "react";
import { thisPhoneEndpoint } from "../notifications/push-client";
import { DialogButton, useDialogForm } from "../ui/dialog";
import { FormButtons } from "../ui/form-buttons";
import { FormFeedback } from "../ui/form-message";
import { Icon } from "../ui/icon";
import { PasswordInput } from "../ui/password-input";
import { logoutOtherDevicesAction } from "./actions";

/** 跟登出這台裝置排在一起 成功後關掉視窗 結果用提示視窗 */
export function LogoutOthersButton({ username }: { username: string }) {
  return (
    <DialogButton
      label={
        <>
          <Icon name="log-out" className="size-4" />
          登出其他裝置
        </>
      }
      title="登出其他裝置"
      icon={<Icon name="log-out" />}
      size="sm"
    >
      {({ done, close }) => <LogoutOthersForm username={username} onDone={done} onCancel={close} />}
    </DialogButton>
  );
}

type LogoutOthersFormProps = { username: string; onDone: (message: string | undefined) => void; onCancel: () => void };

/** 要再輸入目前的密碼 偷到 cookie 的人不能把本人登出 */
export function LogoutOthersForm({ username, onDone, onCancel }: LogoutOthersFormProps) {
  const { state, pending, formProps } = useDialogForm(logoutOtherDevicesAction, onDone);
  const passwordId = useId();
  // 其他手機的通知跟著舊的登入一起失效 這支要留著
  const [endpoint, setEndpoint] = useState("");

  useEffect(() => {
    thisPhoneEndpoint()
      .then((value) => setEndpoint(value ?? ""))
      .catch(() => {});
  }, []);

  return (
    <form {...formProps} className="stack">
      <input type="hidden" name="pushEndpoint" value={endpoint} />
      {/* 讓密碼管理工具知道是哪個帳號的密碼 */}
      <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
      <p>這台裝置保持登入，其他裝置（包括別人拿走的登入）都要重新登入，其他手機的通知也會關掉。</p>
      {/* 密碼欄位裡有按鈕 label 不能包住它 改用 htmlFor 對應 */}
      <div className="field">
        <label htmlFor={passwordId} className="field-label">
          目前的密碼
        </label>
        <PasswordInput id={passwordId} name="password" required autoComplete="current-password" data-autofocus />
      </div>
      {!pending && <FormFeedback state={{ error: state.error }} />}
      <FormButtons pending={pending} onCancel={onCancel} label="登出其他裝置" pendingLabel="登出中…" icon="log-out" />
    </form>
  );
}
