import { ProjectContextView } from "./_components/ProjectContextView";

/* Route: /repos/:repoId/context?path=. Thin entry — the screen lives in _components/ProjectContextView. */
export default async function ProjectContextPage({ params }: { params: Promise<{ repoId: string }> }) {
  const { repoId } = await params;
  return <ProjectContextView repoId={repoId} />;
}
