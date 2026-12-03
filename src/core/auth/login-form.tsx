"use client";

import { useActionState, useId } from "react";
import { FormMessage } from "../ui/form-message";
import { PasswordInput } from "../ui/password-input";
import { login, type AuthFormState } from "./actions";
import { CaptchaField } from "./captcha-field";
import { credentialsHint } from "./messages";

export function LoginForm({ captchaSrc, next }: { captchaSrc: string; next?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(login, {});
  const passwordId = useId();

  return (
    <form action={action} className="stack">
      {next && <input type="hidden" name="next" value={next} />}
      <label className="field">
        <span className="field-label">帳號</span>
        {/* 送出後 React 會重設表單 用 key 讓帳號欄位帶回剛才輸入的值 */}
        <input
          key={state.username ?? ""}
          name="username"
          defaultValue={state.username}
          required
          autoFocus
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          className="input"
        />
      </label>
      {/* 密碼欄位裡有按鈕 label 不能包住它 改用 htmlFor 對應 */}
      <div className="field">
        <label htmlFor={passwordId} className="field-label">
          密碼
        </label>
        <PasswordInput id={passwordId} name="password" required autoComplete="current-password" />
      </div>
      <CaptchaField src={captchaSrc} resetSignal={state} />
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {credentialsHint(state.error) && <p className="leading-relaxed">{credentialsHint(state.error)}</p>}
      <button disabled={pending} className="btn-primary w-full">
        {pending ? "登入中…" : "登入"}
      </button>
    </form>
  );
}
