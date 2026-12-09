import { SkillView } from "../_components/SkillView";

/* Route: /skills/:id?tab= — one skill on the chosen tab. */
export default async function SkillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SkillView id={id} />;
}
