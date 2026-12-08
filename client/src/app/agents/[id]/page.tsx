import { AgentEditorView } from "./_components/AgentEditorView";

/* Route: /agents/:id (Agent Editor). Thin route entry — resolves the route
   param; the screen lives in _components/AgentEditorView. */
export default async function AgentEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AgentEditorView id={id} />;
}
