"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/core/ui/empty-state";
import { ExternalImage } from "@/core/ui/external-image";
import { filterAgents, type AgentFilter, type AgentSummary, type Rarity } from "../../lib/agents";
import { agentHref } from "../../lib/urls";
import { ElementBadge, GameIcon } from "./zzz-visuals";

/** 篩選的選項只列這個帳號有的 照第一次出現的順序 */
const optionsOf = (agents: AgentSummary[], pick: (agent: AgentSummary) => string | null) => [...new Set(agents.map(pick).filter((value): value is string => value !== null))];

/** 稀有度 屬性 職業三排篩選 點了再點一次取消 */
export function AgentGrid({ accountId, agents }: { accountId: number; agents: AgentSummary[] }) {
  const [filter, setFilter] = useState<AgentFilter>({});
  if (agents.length === 0) return <EmptyState compact icon="users" title="還沒有代理人" />;
  const shown = filterAgents(agents, filter);
  const toggle = (key: keyof AgentFilter, value: string) => setFilter((current) => ({ ...current, [key]: current[key] === value ? undefined : value }));
  const rarities = (["S", "A"] as Rarity[]).filter((rarity) => agents.some((agent) => agent.rarity === rarity));

  return (
    <div className="stack">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="篩選代理人">
        {rarities.map((rarity) => (
          <button key={rarity} type="button" aria-pressed={filter.rarity === rarity} onClick={() => toggle("rarity", rarity)} className="zzz-filter">
            {rarity} 級
          </button>
        ))}
        {optionsOf(agents, (agent) => agent.element.name).map((name) => (
          <button key={name} type="button" aria-pressed={filter.element === name} onClick={() => toggle("element", name)} className="zzz-filter">
            <ElementBadge tag={agents.find((agent) => agent.element.name === name)!.element} decorative />
            {name}
          </button>
        ))}
        {optionsOf(agents, (agent) => agent.profession.name).map((name) => (
          <button key={name} type="button" aria-pressed={filter.profession === name} onClick={() => toggle("profession", name)} className="zzz-filter">
            <GameIcon tag={{ ...agents.find((agent) => agent.profession.name === name)!.profession, name: "" }} size={16} />
            {name}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState compact icon="search" title="沒有符合篩選的代理人" />
      ) : (
        <ul className="zzz-agents">
          {shown.map((agent) => (
            <li key={agent.id}>
              <AgentTile accountId={accountId} agent={agent} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 方形頭像在深灰底上 左上等級字母 右上屬性 下緣等級與意象 */
function AgentTile({ accountId, agent }: { accountId: number; agent: AgentSummary }) {
  const name = agent.name ?? "代理人";
  return (
    <Link href={agentHref(accountId, agent.id)} className="zzz-agent" data-rank={agent.rarity ?? undefined}>
      <span className="zzz-agent-art">
        <ExternalImage src={agent.image} alt="" fill className="object-cover object-top" />
        {agent.rarity && <span className="zzz-agent-rank">{agent.rarity}</span>}
        <span className="zzz-agent-element">
          <ElementBadge tag={agent.element} />
        </span>
        <span className="zzz-agent-band">
          <span>Lv.{agent.level ?? "?"}</span>
          {agent.rank !== null && <span>M{agent.rank}</span>}
        </span>
      </span>
      <span className="zzz-agent-name">{name}</span>
    </Link>
  );
}
