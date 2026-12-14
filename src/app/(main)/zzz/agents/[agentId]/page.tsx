import { zzzInfo } from "@/modules/zzz/info";
import { ZzzAgentPage } from "@/modules/zzz/web/pages/agent-page";

export default function Page({ params, searchParams }: PageProps<"/zzz/agents/[agentId]">) {
  return <ZzzAgentPage info={zzzInfo} params={params} searchParams={searchParams} />;
}
