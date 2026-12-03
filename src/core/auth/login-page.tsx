import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { logError } from "../errors";
import type { SearchParams } from "../module";
import { LoadingState, Skeleton } from "../ui/skeleton";
import { AuthCard, AuthNotice } from "./auth-card";
import { LoginForm } from "./login-form";
import { captchaImageUrl } from "./messages";
import { ResetDoneToast } from "./reset-done-toast";
import { hasAnyUser } from "./users";

export function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthCard title="登入" footer={<LoginFooter />}>
      <Suspense fallback={null}>
        <DeletedNotice searchParams={searchParams} />
        <ResetDoneNotice searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginGate searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

/** 刪除帳號後導回這裡 cookie 已經刪掉 只能靠網址參數說明 */
export async function DeletedNotice({ searchParams }: { searchParams: SearchParams }) {
  if ((await searchParams).deleted !== "1") return null;
  return <AuthNotice icon="circle-check">帳號已刪除。謝謝你用過 AllHub。</AuthNotice>;
}

/** 用站長給的連結設好新密碼後導回這裡 */
export async function ResetDoneNotice({ searchParams }: { searchParams: SearchParams }) {
  if ((await searchParams).reset !== "1") return null;
  return <ResetDoneToast />;
}

function LoginFooter() {
  return (
    <>
      <span>沒有帳號或忘記密碼？請找站長。</span>
      <Link href="/terms" className="link whitespace-nowrap">
        使用聲明
      </Link>
    </>
  );
}

/** 還沒有帳號時只顯示說明 站長帳號只能在電腦上建立 註冊頁要有站長的邀請 */
export async function LoginGate({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const { next } = await searchParams;
  return (await hasAccounts()) ? <LoginForm captchaSrc={captchaImageUrl("login")} next={typeof next === "string" ? next : undefined} /> : <NoAccountNotice />;
}

async function hasAccounts(): Promise<boolean> {
  try {
    return await hasAnyUser();
  } catch (error) {
    // 查不到資料庫時照樣顯示表單 登入時會再回暫時無法登入 log 只記錯誤種類
    logError("auth", "查詢帳號時發生錯誤", error);
    return true;
  }
}

function NoAccountNotice() {
  return (
    <div className="stack">
      <AuthNotice icon="info">
        尚未建立帳號，請在電腦執行 <code className="whitespace-nowrap">npm run account create</code>
      </AuthNotice>
      <p className="leading-relaxed">建立後重新整理這一頁就能登入。第一個帳號（站長）要在電腦上建立，之後的人用站長的邀請連結註冊。</p>
    </div>
  );
}

/** 帳號 密碼 驗證碼三個欄位與登入鈕 跟表單一樣高 出現時才不會跳 */
function LoginFormSkeleton() {
  return (
    <LoadingState className="stack">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="field">
          <Skeleton className="h-5 w-14 rounded" />
          <Skeleton className="h-11 rounded-lg" />
        </div>
      ))}
      <Skeleton className="h-11 rounded-lg" />
    </LoadingState>
  );
}
