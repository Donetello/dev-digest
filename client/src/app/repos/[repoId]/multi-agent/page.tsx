import { MultiAgentEntry } from "./_components/MultiAgentEntry";

/* Route: /repos/:repoId/multi-agent — the sidebar item. Thin entry — the screen lives in
   _components/MultiAgentEntry. */
export default async function MultiAgentPage({ params }: { params: Promise<{ repoId: string }> }) {
  const { repoId } = await params;
  return <MultiAgentEntry repoId={repoId} />;
}
