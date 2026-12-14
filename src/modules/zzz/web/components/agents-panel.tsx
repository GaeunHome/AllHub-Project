import { requireModule } from "@/core/auth";
import { externalAssetUrl } from "@/core/external-url";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { sortAgents } from "../../lib/agents";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedAgents } from "../../service/cached";
import { refreshLoginAfter } from "../cookie-flag";
import { AgentGrid } from "./agent-grid";
import { ZzzTitle } from "./zzz-visuals";

/** 我的代理人 等級高的在前 圖片網址在伺服器端先經過 externalAssetUrl */
export async function AgentsPanel({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const result = await cachedAgents(user.id, account.id);
  refreshLoginAfter(user.id, account.id, result);
  const agents = result.ok ? sortAgents(result.agents).map((agent) => ({ ...agent, image: externalAssetUrl(agent.image) })) : [];

  return (
    <section aria-labelledby="zzz-agents-title" className="stack">
      <ZzzTitle id="zzz-agents-title">我的代理人{result.ok && <span className="text-base font-bold text-ink-soft tabular-nums">（{agents.length}）</span>}</ZzzTitle>
      {result.ok ? (
        <AgentGrid accountId={account.id} agents={agents} />
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          {result.message}
        </p>
      )}
    </section>
  );
}

export function AgentsPanelSkeleton() {
  return (
    <LoadingState label="載入代理人…" className="stack">
      <Skeleton className="h-7 w-40" />
      <div className="zzz-agents">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/5] w-full rounded-md" />
        ))}
      </div>
    </LoadingState>
  );
}
