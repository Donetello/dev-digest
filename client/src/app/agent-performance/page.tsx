import React from "react";
import { AgentPerformanceView } from "./_components/AgentPerformanceView/AgentPerformanceView";

/* Route: /agent-performance. Thin route entry; the screen lives in _components/AgentPerformanceView.
   Suspense: the screen reads the period from the address, which a prerendered page does not know. */
export default function AgentPerformancePage() {
  return (
    <React.Suspense fallback={null}>
      <AgentPerformanceView />
    </React.Suspense>
  );
}
