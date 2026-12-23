import { MultiRunView } from "./_components/MultiRunView";

/* Route: /repos/:repoId/multi-agent/:id?view&agent&finding&trace. Thin entry — the screen lives in
   _components/MultiRunView. The key drops the view's memory when another run is opened. */
export default async function MultiRunPage({ params }: { params: Promise<{ repoId: string; id: string }> }) {
  const { repoId, id } = await params;
  return <MultiRunView key={id} repoId={repoId} runId={id} />;
}
