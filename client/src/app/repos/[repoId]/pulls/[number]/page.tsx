import { PrDetailView } from "./_components/PrDetailView";

/* Route: /repos/:repoId/pulls/:number (PR detail). Thin route entry — resolves
   the route params; the screen (data hooks, tabs, trace drawer) lives in
   _components/PrDetailView. */
export default async function PRDetailPage({
  params,
}: {
  params: Promise<{ repoId: string; number: string }>;
}) {
  const { repoId, number } = await params;
  return <PrDetailView repoId={repoId} number={number} />;
}
