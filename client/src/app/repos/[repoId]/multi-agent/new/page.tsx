import { ConfigureRunView } from "./_components/ConfigureRunView";

/* Route: /repos/:repoId/multi-agent/new?pr=<number>&agents=<id,id>. Thin entry — the screen lives in
   _components/ConfigureRunView. */
export default async function ConfigureRunPage({ params }: { params: Promise<{ repoId: string }> }) {
  const { repoId } = await params;
  return <ConfigureRunView repoId={repoId} />;
}
