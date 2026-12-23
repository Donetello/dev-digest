import { CiRunsLayout } from "./_components/CiRunsLayout/CiRunsLayout";

/* Layout for /ci-runs: the app shell around the page. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <CiRunsLayout>{children}</CiRunsLayout>;
}
