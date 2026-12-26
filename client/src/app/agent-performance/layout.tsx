import { AgentPerformanceLayout } from "./_components/AgentPerformanceLayout/AgentPerformanceLayout";

/* Layout for /agent-performance: the app shell around the page. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AgentPerformanceLayout>{children}</AgentPerformanceLayout>;
}
