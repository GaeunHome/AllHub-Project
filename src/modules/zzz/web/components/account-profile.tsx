import { requireModule } from "@/core/auth";
import { externalAssetUrl } from "@/core/external-url";
import { groupDigits } from "@/core/number";
import { Avatar } from "@/core/ui/avatar";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { serverLabel } from "../../lib/roles";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedIndex } from "../../service/cached";
import { refreshLoginAfter } from "../cookie-flag";

/** 讀不到的統計 一律寫成一條線 不寫 null */
const stat = (value: number | null) => (value === null ? "—" : groupDigits(value));

/**
 * 帳號的名牌與黃色的統計列 頭像與統計來自戰績首頁 暱稱 伺服器與等級是連結時存的
 * cookie 失效標記交給即時便箋 這裡讀到登入過期只排換新
 */
export async function AccountProfile({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const result = await cachedIndex(user.id, account.id);
  refreshLoginAfter(user.id, account.id, result);
  const name = account.nickname ?? "繩匠";

  return (
    <section aria-label={`${name} 的帳號`} className="stack">
      <div className="zzz-profile">
        <span className="zzz-avatar-ring">
          <Avatar src={result.ok ? externalAssetUrl(result.index.avatar) : null} name={name} size="xl" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2.5">
          <h2 className="max-w-full truncate text-2xl font-black tracking-wide text-ink sm:text-3xl">{name}</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {account.level !== null && <span className="zzz-lv">Lv.{account.level}</span>}
            <span className="chip chip-accent">{serverLabel(account.region)}</span>
            <span className="zzz-uid">UID {account.uid}</span>
            {account.cookieInvalid && (
              <span className="chip chip-danger whitespace-normal">
                <Icon name="circle-alert" className="size-3.5" />
                cookie 已失效，請重新連結
              </span>
            )}
          </div>
        </div>
      </div>
      {result.ok ? (
        <dl className="zzz-stats">
          <Stat label="活躍天數" value={stat(result.index.activeDays)} />
          <Stat label="獲得代理人" value={stat(result.index.agents)} />
          <Stat label="邦布" value={stat(result.index.bangboos)} />
          <Stat label="成就" value={stat(result.index.achievements)} />
          <Stat label="繩網信譽" value={result.index.reputation ?? "—"} text />
        </dl>
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          {result.message}
        </p>
      )}
    </section>
  );
}

function Stat({ label, value, text = false }: { label: string; value: string; text?: boolean }) {
  return (
    <div className="zzz-stat" data-text={text || undefined}>
      <dt className="zzz-stat-label">{label}</dt>
      <dd className="zzz-stat-value">{value}</dd>
    </div>
  );
}

export function AccountProfileSkeleton() {
  return (
    <LoadingState label="載入帳號中…" className="stack">
      <div className="flex items-center gap-5">
        <Skeleton className="size-24 shrink-0 rounded-full sm:size-28" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-20 w-full rounded-lg" />
    </LoadingState>
  );
}
