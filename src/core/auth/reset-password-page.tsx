import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { logError } from "../errors";
import type { SearchParams } from "../module";
import { LoadingState, Skeleton } from "../ui/skeleton";
import { AuthCard, AuthNotice } from "./auth-card";
import { RESET_LINK_MESSAGES, findResetTarget, type ResetTarget } from "./password-reset";
import { ResetPasswordForm } from "./reset-password-form";

/** 公開頁面 proxy 不擋 連結有效才顯示表單 送出時 resetPasswordAction 會再檢查 */
export function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthCard title="重設密碼" subtitle="用站長給你的連結設定新密碼">
      <Suspense fallback={<ResetSkeleton />}>
        <ResetGate searchParams={searchParams} />
      </Suspense>
      <p className="text-center">
        <Link href="/login" className="link">
          回到登入頁
        </Link>
      </p>
    </AuthCard>
  );
}

export async function ResetGate({ searchParams }: { searchParams: SearchParams }) {
  const { token } = await searchParams;
  if (typeof token !== "string" || token === "") return <AuthNotice icon="circle-alert">{RESET_LINK_MESSAGES.invalid}</AuthNotice>;

  // 預先讀取與算繪時停在這裡 只有真正打開連結的請求才驗期限與查資料庫
  await connection();
  const target = await checkToken(token);
  if (!target) return <AuthNotice icon="circle-alert">暫時無法檢查重設密碼連結，請稍後再試</AuthNotice>;
  if (!target.ok) return <AuthNotice icon="circle-alert">{RESET_LINK_MESSAGES[target.problem]}</AuthNotice>;
  return <ResetPasswordForm token={token} username={target.username} />;
}

async function checkToken(token: string): Promise<ResetTarget | null> {
  try {
    return await findResetTarget(token, new Date());
  } catch (error) {
    // 錯誤訊息可能帶著使用者 id log 只記錯誤種類
    logError("auth", "檢查重設密碼連結時發生錯誤", error);
    return null;
  }
}

function ResetSkeleton() {
  return (
    <LoadingState className="stack">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-11 rounded-lg" />
      ))}
    </LoadingState>
  );
}
