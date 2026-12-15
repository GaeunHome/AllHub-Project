"use client";

import { useActionState, useOptimistic, useTransition } from "react";
import type { FormState } from "@/core/ui/form-message";
import { useToast } from "@/core/ui/toast";
import { withToast } from "@/core/ui/toast-queue";
import { DAILY_NEW_OPTIONS, type DailyNew } from "../../../lib/rules";
import { setDailyNewAction } from "../../actions";

/** 按了就存 先換好畫面再等伺服器 失敗時跳提示並換回來 */
export function DailyNewPicker({ value }: { value: DailyNew }) {
  const toast = useToast();
  const [, formAction] = useActionState<FormState, FormData>(withToast(toast, setDailyNewAction, { fallback: "已儲存" }), {});
  const [shown, setShown] = useOptimistic(value);
  const [, startTransition] = useTransition();

  const choose = (next: DailyNew) => {
    if (next === shown) return;
    const data = new FormData();
    data.set("dailyNew", String(next));
    startTransition(() => {
      setShown(next);
      formAction(data);
    });
  };

  return (
    <div role="group" aria-label="每天新單字" className="segmented">
      {DAILY_NEW_OPTIONS.map((option) => (
        <button key={option} type="button" aria-pressed={option === shown} onClick={() => choose(option)} className="segmented-option tabular-nums">
          {option}
        </button>
      ))}
    </div>
  );
}
