/* AgentEditor — agent editor tabs: Config (model + system prompt), Skills
   (linked skills in prompt order), Context (project documents attached to the agent), Evals
   (eval cases and metrics), Stats (runs, cost and accept rate of a period) and CI (Export to CI and its runs).
   Tab state still lives in ?tab= for forward-compatibility. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import Link from "next/link";
import { ContextTab } from "@/components/project-context";
import { EvalsPanel } from "@/components/eval/EvalsPanel/EvalsPanel";
import { CiTab } from "./_components/CiTab";
import { ConfigTab } from "./_components/ConfigTab";
import { SkillsTab } from "./_components/SkillsTab";
import { StatsTab } from "./_components/StatsTab";
import { TABS } from "./constants";
import { s } from "./styles";

export function AgentEditor({ agent, tab, onTab }: { agent: Agent; tab: string; onTab: (t: string) => void }) {
  const t = useTranslations("agents");
  const tabs = TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "skills" ? (
          <SkillsTab key={agent.id} agent={agent} />
        ) : tab === "context" ? (
          <ContextTab
            key={agent.id}
            owner={{ kind: "agent", id: agent.id }}
            title={t("context.title")}
            intro={(repo) => t("context.intro", { repo })}
            badge={(attached, total) => t("context.badge", { attached, total })}
            hint={agent.strategy === "single-pass" ? undefined : t(`context.hint.${agent.strategy}`)}
          />
        ) : tab === "stats" ? (
          <StatsTab key={agent.id} agentId={agent.id} />
        ) : tab === "ci" ? (
          <CiTab key={agent.id} agent={agent} />
        ) : tab === "evals" ? (
          <EvalsPanel
            key={agent.id}
            owner={{ kind: "agent", id: agent.id, name: agent.name }}
            headerAction={<DashboardLink agentId={agent.id} />}
          />
        ) : (
          // key: a different agent remounts the form, so its draft starts from that agent.
          <ConfigTab key={agent.id} agent={agent} />
        )}
      </div>
    </div>
  );
}

/** The Evals tab's link to the agent's own dashboard (Task 16 builds that page). */
function DashboardLink({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  return (
    <Link href={`/eval/${agentId}`} style={{ color: "var(--accent-text)", fontSize: 13 }}>
      {t("evalsTab.dashboardLink")}
    </Link>
  );
}
