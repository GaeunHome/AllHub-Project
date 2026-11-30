"use client";

import { useEffect, useRef } from "react";
import { ToastProvider, useToast } from "../ui/toast";

/** 登入頁不在 AppShell 裡 沒有提示視窗 重設密碼導回來時自己帶一個 */
export function ResetDoneToast() {
  return (
    <ToastProvider>
      <Announce />
    </ToastProvider>
  );
}

function Announce() {
  const toast = useToast();
  const shown = useRef(false);
  useEffect(() => {
    // 開發模式的 StrictMode 會跑兩次 只跳一則
    if (shown.current) return;
    shown.current = true;
    toast.success("已設定新密碼，請用新密碼登入");
  }, [toast]);
  return null;
}
