import Link from "next/link";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { EmptyState } from "@/core/ui/empty-state";
import { FormMessage } from "@/core/ui/form-message";
import { HomeCard } from "@/core/ui/home-card";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { checkinAction } from "../actions";
import { batteryFullAt, batteryFullText, percentOf } from "../../lib/battery";
import { cookieFlagOf } from "../../lib/responses";
import { serverLabel } from "../../lib/roles";
import { accountHref, ZZZ_HREF } from "../../lib/urls";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedAccounts, cachedCheckin, cachedNote } from "../../service/cached";
import { AccountActionForm } from "../components/account-action-form";
import { refreshLoginAfter, syncCookieFlagAfter } from "../cookie-flag";

// web 層不能 import 模組根目錄 名稱 圖示 點綴色由 src/app 從 info.ts 傳進來
export function ZzzHomeCard({ info }: { info: ModuleInfo }) {
  return (
    <HomeCard info={info} title="電量與簽到" art="/images/scenes/banner-zzz.svg" skeleton={<RowSkeleton />}>
      <ZzzHome />
    </HomeCard>
  );
}

/** 自己的帳號一個一列 每列各自用 Suspense 向 HoYoLAB 查 */
export async function ZzzHome() {
  const user = await requireModule("zzz");
  const accounts = await cachedAccounts(user.id);
  if (accounts.length === 0) {
    return (
      <EmptyState
        compact
        icon="videotape"
        title="還沒有連結 HoYoLAB 帳號"
        action={
          <Link href={ZZZ_HREF} className="btn-secondary">
            連結帳號
          </Link>
        }
      />
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-line">
      {accounts.map((account) => (
        <li key={account.id} className="py-4 first:pt-0 last:pb-0">
          <Suspense fallback={<RowSkeleton />}>
            <AccountRow account={account} />
          </Suspense>
        </li>
      ))}
    </ul>
  );
}

/** 跟絕區零頁讀同一份快取 電量是大數字 旁邊是回滿時間與簽到 */
export async function AccountRow({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const [note, checkin] = await Promise.all([cachedNote(user.id, account.id), cachedCheckin(user.id, account.id)]);
  if (!note.ok && note.loginExpired) refreshLoginAfter(user.id, account.id, note);
  else syncCookieFlagAfter(user.id, account, cookieFlagOf(note));
  const now = new Date();

  return (
    <div className="stack">
      <Link href={accountHref(account.id)} className="group flex min-w-0 items-center gap-2 pointer-coarse:min-h-11">
        <span className="chip chip-accent shrink-0">{serverLabel(account.region)}</span>
        <span className="truncate font-semibold text-ink group-hover:text-brand-ink">{account.nickname ?? "繩匠"}</span>
        {account.level !== null && <span className="shrink-0 text-sm text-ink-soft tabular-nums">Lv.{account.level}</span>}
        <Icon name="chevron-right" className="size-4 shrink-0 text-ink-soft" />
      </Link>
      {note.ok ? (
        <div className="panel flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="flex items-baseline gap-1">
              <span className="sr-only">電量</span>
              <span className="text-4xl leading-none font-black text-ink tabular-nums">{note.note.battery ?? "—"}</span>
              <span className="text-ink-soft tabular-nums">/{note.note.batteryMax ?? "—"}</span>
            </p>
            <p className="flex items-center gap-1.5 text-ink">
              <Icon name="clock" className="size-4 text-accent" />
              {batteryFullText(note.note, batteryFullAt(note.note, note.fetchedAt, now), now) ?? "回滿時間不明"}
            </p>
          </div>
          <div aria-hidden className="progress-track">
            <div className="progress-fill" style={{ width: `${percentOf(note.note.battery, note.note.batteryMax)}%` }} />
          </div>
          <p className="flex items-center justify-between gap-3 text-ink">
            <span>今日活躍度</span>
            <span className="font-semibold tabular-nums">
              {note.note.engagement ?? "—"}/{note.note.engagementMax ?? "—"}
            </span>
          </p>
        </div>
      ) : note.cookieInvalid ? (
        <p className="flex flex-wrap items-center gap-3">
          <span className="chip chip-danger">
            <Icon name="circle-alert" className="size-3.5" />
            cookie 已失效
          </span>
          <Link href={accountHref(account.id)} className="link">
            到絕區零頁重新連結
          </Link>
        </p>
      ) : (
        <FormMessage tone="error">{note.message}</FormMessage>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-ink">{checkin.ok && checkin.info.totalSignDay !== null ? `本月已簽 ${checkin.info.totalSignDay} 天` : "每日簽到"}</span>
        {checkin.ok && checkin.info.isSigned ? (
          <span className="chip chip-success">
            <Icon name="check" className="size-3.5" />
            今天已簽到
          </span>
        ) : (
          <span className="flex">
            <AccountActionForm action={checkinAction} accountId={account.id} label="簽到" pendingLabel="簽到中…" icon="calendar-check" />
          </span>
        )}
      </div>
    </div>
  );
}

function RowSkeleton() {
  return (
    <LoadingState label="向 HoYoLAB 查詢電量…" className="stack">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-28 rounded-xl" />
    </LoadingState>
  );
}
