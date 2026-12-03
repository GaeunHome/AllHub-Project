"use client";

import { startTransition, useActionState, useOptimistic, type ReactNode } from "react";
import { BUSY_CLASS } from "../ui/action-button";
import type { FormState } from "../ui/form-message";
import { useToast } from "../ui/toast";
import { withToast } from "../ui/toast-queue";
import { setModuleAccessAction } from "./actions";

type ModuleSwitchProps = { userId: string; moduleId: string; allowed: boolean; label: string; children: ReactNode };

/** 開關即存 先改畫面再等伺服器 失敗時退回原本的狀態 錯誤用提示視窗 */
export function ModuleSwitch({ userId, moduleId, allowed, label, children }: ModuleSwitchProps) {
  const toast = useToast();
  const [shown, setShown] = useOptimistic(allowed);
  const [, formAction, pending] = useActionState<FormState, FormData>(withToast(toast, setModuleAccessAction), {});

  const save = (next: boolean) => {
    // 送出中不設 disabled 停用的輸入框會丟掉焦點 改成不理重複的點擊
    if (pending) return;
    const formData = new FormData();
    formData.set("userId", userId);
    formData.set("moduleId", moduleId);
    formData.set("allowed", String(next));
    startTransition(() => {
      setShown(next);
      formAction(formData);
    });
  };

  return (
    // 整列都是 label 開關比手指小 點名稱也能切換
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      {children}
      <input type="checkbox" role="switch" aria-label={label} aria-disabled={pending || undefined} checked={shown} onChange={(event) => save(event.target.checked)} className={`switch ${BUSY_CLASS}`} />
    </label>
  );
}
