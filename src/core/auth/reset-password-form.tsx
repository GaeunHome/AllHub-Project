"use client";

import { useActionState, useId } from "react";
import { FormMessage, type FormState } from "../ui/form-message";
import { Icon } from "../ui/icon";
import { InfoTip } from "../ui/info-tip";
import { PasswordInput } from "../ui/password-input";
import { resetPasswordAction } from "./actions";
import { PASSWORD_CASE_RULE, PASSWORD_MIN_LENGTH } from "./password-rules";

const FIELDS = [
  { name: "newPassword", label: "新密碼" },
  { name: "confirmPassword", label: "再輸入一次新密碼" },
] as const;

/** 只有兩個密碼欄位 連結跟著表單送出 伺服器再驗一次 */
export function ResetPasswordForm({ token, username }: { token: string; username: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resetPasswordAction, {});
  const id = useId();

  return (
    <form action={action} className="stack">
      <input type="hidden" name="token" value={token} />
      {/* 讓密碼管理工具知道是哪個帳號的密碼 */}
      <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
      <p className="text-center">
        幫帳號 <strong className="break-all">{username}</strong> 設定新密碼
      </p>
      {/* 密碼欄位裡有按鈕 label 不能包住它 改用 htmlFor 對應 */}
      {FIELDS.map((field, index) => (
        <div key={field.name} className="field">
          <span className="flex items-center gap-1">
            <label htmlFor={`${id}-${field.name}`} className="field-label">
              {field.label}
            </label>
            {field.name === "newPassword" && <InfoTip label="新密碼的規則">至少 {PASSWORD_MIN_LENGTH} 字，{PASSWORD_CASE_RULE}，設好後所有裝置都會登出</InfoTip>}
          </span>
          <PasswordInput id={`${id}-${field.name}`} name={field.name} required minLength={PASSWORD_MIN_LENGTH} autoComplete="new-password" autoFocus={index === 0} />
        </div>
      ))}
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <button disabled={pending} className="btn-primary w-full">
        <Icon name="key-round" className="size-4" />
        {pending ? "設定中…" : "設定新密碼"}
      </button>
    </form>
  );
}
