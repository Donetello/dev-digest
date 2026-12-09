import { AgentsLayout } from "./_components/AgentsLayout";

/* Layout for /agents/*: the agent list stays mounted while the page changes. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AgentsLayout>{children}</AgentsLayout>;
}
