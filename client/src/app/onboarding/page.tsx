/* /onboarding — first run (no repos yet) shows the 3-step wizard
   (_components/OnboardingWizard); with repos it is the plain Add Repository
   screen (_components/AddRepoView), reached from "Add repository…". */
"use client";

import { useRepos } from "@/lib/hooks";
import { OnboardingWizard } from "./_components/OnboardingWizard";
import { AddRepoView } from "./_components/AddRepoView";

export default function OnboardingPage() {
  const { data: repos, isError } = useRepos();
  // Wait for the list so an existing user never sees the wizard flash.
  if (!repos && !isError) return null;
  return repos && repos.length > 0 ? <AddRepoView /> : <OnboardingWizard />;
}
