import { OnboardingTourView } from "./_components/OnboardingTourView";

/* Route: /repos/:repoId/onboarding-tour (#architecture-overview … #first-tasks). Thin entry — the screen lives in
   _components/OnboardingTourView. */
export default async function OnboardingTourPage({ params }: { params: Promise<{ repoId: string }> }) {
  const { repoId } = await params;
  return <OnboardingTourView repoId={repoId} />;
}
