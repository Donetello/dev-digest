import { AgentEvalView } from "./_components/AgentEvalView/AgentEvalView";

/* Route: /eval/:agentId (per-agent eval dashboard). Thin route entry — resolves the route param;
   the screen lives in _components/AgentEvalView. */
export default async function AgentEvalPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  return <AgentEvalView agentId={agentId} />;
}
