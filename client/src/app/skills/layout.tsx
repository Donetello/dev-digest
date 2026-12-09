import { SkillsLabLayout } from "./_components/SkillsLabLayout";

/* Layout for /skills/*: the skill list stays mounted while the page changes. */
export default function SkillsLayout({ children }: { children: React.ReactNode }) {
  return <SkillsLabLayout>{children}</SkillsLabLayout>;
}
