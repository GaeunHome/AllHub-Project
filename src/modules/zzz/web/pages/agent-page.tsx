import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import { parseSerialId } from "@/core/ids";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { BackLink } from "@/core/ui/back-link";
import { EmptyState } from "@/core/ui/empty-state";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { PageTheme } from "@/core/ui/page-theme";
import { accountHref, ZZZ_HREF } from "../../lib/urls";
import { cachedAccounts, cachedAgent, cachedWikiPortrait } from "../../service/cached";
import { pickAccount } from "../account-tabs";
import { AgentDetailView } from "../components/agent-detail";
import { refreshLoginAfter } from "../cookie-flag";

type Params = Promise<{ agentId: string }>;

// web 不能 import 模組根目錄 info 由 src/app 傳進來
export function ZzzAgentPage({ info, params, searchParams }: { info: ModuleInfo; params: Params; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-zzz page-stack">
      <Suspense fallback={<AgentSkeleton />}>
        <AgentArea params={params} searchParams={searchParams} />
      </Suspense>
    </PageTheme>
  );
}

/**
 * 代理人 id 只收正整數 不然 404 帳號只從自己的清單挑
 * 一次只問一個代理人 每個代理人各自快取
 */
export async function AgentArea({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requireModule("zzz");
  const agentId = parseSerialId((await params).agentId);
  if (agentId === null) notFound();
  const accounts = await cachedAccounts(user.id);
  const account = pickAccount(accounts, (await searchParams).account);
  if (!account) {
    return (
      <EmptyState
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

  const result = await cachedAgent(user.id, account.id, agentId);
  refreshLoginAfter(user.id, account.id, result);
  // 全身立繪在百科 讀不到時畫面退回戰績的胸像
  const wiki = result.ok ? result.agent?.wikiEntry : null;
  const fullPortrait = result.ok && result.agent && wiki ? await cachedWikiPortrait(wiki, result.agent.skinName) : null;
  return (
    <div className="page-stack">
      <BackLink href={accountHref(account.id)}>{account.nickname ?? "絕區零"} 的代理人</BackLink>
      {!result.ok ? (
        <p className="notice">
          <Icon name="circle-alert" />
          {result.message}
        </p>
      ) : result.agent ? (
        <AgentDetailView agent={result.agent} fullPortrait={fullPortrait} />
      ) : (
        <EmptyState icon="users" title="這個帳號沒有這個代理人" />
      )}
    </div>
  );
}

function AgentSkeleton() {
  return (
    <LoadingState label="載入代理人…" className="page-stack">
      <Skeleton className="h-9 w-48" />
      <div className="zzz-detail">
        <Skeleton className="aspect-[4/5] w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    </LoadingState>
  );
}
