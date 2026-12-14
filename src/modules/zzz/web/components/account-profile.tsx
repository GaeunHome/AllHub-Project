import { requireModule } from "@/core/auth";
import { externalAssetUrl } from "@/core/external-url";
import { groupDigits } from "@/core/number";
import { ActionButton } from "@/core/ui/action-button";
import { Avatar } from "@/core/ui/avatar";
import { Fact, FactList } from "@/core/ui/fact-list";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { removeAccountAction } from "../actions";
import { serverLabel } from "../../lib/roles";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedIndex } from "../../service/cached";
import { refreshLoginAfter, syncCookieFlagAfter } from "../cookie-flag";

/** 讀不到的統計 一律寫成一條線 不寫 null */
const stat = (value: number | null) => (value === null ? "—" : groupDigits(value));

/**
 * 帳號的名牌 頭像與統計來自戰績首頁 暱稱 伺服器與等級是連結時存的
 * 讀不到時原因留在這一塊 cookie 失效標記與自動換新在回應後處理
 */
export async function AccountProfile({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const result = await cachedIndex(user.id, account.id);
  // 登入過期而且有 stoken 時標記交給換新決定 先清掉的話換新被拒會再寄一次通知
  if (result.ok || !result.loginExpired) syncCookieFlagAfter(user.id, account, result.cookieInvalid);
  refreshLoginAfter(user.id, account.id, result);
  const name = account.nickname ?? "繩匠";

  return (
    <section aria-label={`${name} 的帳號`} className="card stack">
      <div className="flex flex-wrap items-center gap-5">
        <Avatar src={result.ok ? externalAssetUrl(result.index.avatar) : null} name={name} size="xl" />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
          <h2 className="max-w-full truncate text-2xl font-bold text-ink">{account.nickname ?? "（未知暱稱）"}</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip chip-accent">{serverLabel(account.region)}</span>
            <span className="chip">
              UID <span className="tabular-nums">{account.uid}</span>
            </span>
            {account.level !== null && (
              <span className="chip">
                繩網等級 <span className="tabular-nums">{account.level}</span>
              </span>
            )}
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
        <FactList>
          <Fact label="活躍天數">{stat(result.index.activeDays)}</Fact>
          <Fact label="代理人">{stat(result.index.agents)}</Fact>
          <Fact label="邦布">{stat(result.index.bangboos)}</Fact>
          <Fact label="成就">{stat(result.index.achievements)}</Fact>
          <Fact label="繩網信譽">{result.index.reputation ?? "—"}</Fact>
        </FactList>
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          {result.message}
        </p>
      )}
      <details className="disclosure text-sm">
        <summary>
          <Icon name="settings" className="size-4" />
          帳號設定
        </summary>
        <ActionButton
          action={removeAccountAction}
          fields={{ accountId: account.id }}
          confirmMessage={`確定移除「${account.nickname ?? account.uid}」？之後要重新連結才會再出現。`}
          pendingLabel={
            <>
              <Icon name="trash-2" className="size-4" />
              移除中…
            </>
          }
          className="btn-danger"
        >
          <Icon name="trash-2" className="size-4" />
          移除這個帳號
        </ActionButton>
      </details>
    </section>
  );
}

export function AccountProfileSkeleton() {
  return (
    <LoadingState label="載入帳號中…" className="card stack">
      <div className="flex items-center gap-5">
        <Skeleton className="size-24 shrink-0 rounded-full sm:size-28" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
      </div>
      <Skeleton className="h-40 w-full" />
    </LoadingState>
  );
}
