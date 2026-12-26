/* CiTab — the CI tab of an agent: where it is installed, the CI gate, recent CI runs and the Export wizard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Icon, SelectInput, Skeleton } from "@devdigest/ui";
import type { Agent, CiFailOn, CiInstallation } from "@devdigest/shared";
import { CiRunsTable } from "@/components/ci/CiRunsTable/CiRunsTable";
import { formatRunTime } from "@/components/eval/helpers";
import { useUpdateAgent } from "@/lib/hooks/agents";
import { useAgentCi } from "@/lib/hooks/ci";
import { ExportWizard } from "./_components/ExportWizard";

const FAIL_ON: readonly CiFailOn[] = ["never", "critical", "warning", "any"];
const sectionTitle: React.CSSProperties = { fontSize: 13, fontWeight: 700, marginBottom: 8 };

export function CiTab({ agent }: { agent: Agent }) {
  const t = useTranslations("ci");
  const tAgents = useTranslations("agents");
  const ci = useAgentCi(agent.id);
  const update = useUpdateAgent();
  const [wizard, setWizard] = React.useState<{ repoId: string | null } | null>(null);

  const installations = ci.data?.installations ?? [];
  const active = installations.filter((i) => i.status === "active").length;
  const latest = [...installations].sort((a, b) => b.installed_at.localeCompare(a.installed_at))[0];
  const failOn = update.isPending ? (update.variables.patch.ci_fail_on ?? agent.ci_fail_on) : agent.ci_fail_on;

  let body: React.ReactNode;
  if (ci.isLoading) {
    body = (
      <div role="status" aria-label={t("ciTab.loading")} style={{ display: "grid", gap: 10 }}>
        <Skeleton height={48} />
        <Skeleton height={48} />
      </div>
    );
  } else if (!ci.data) {
    body = <ErrorState title={t("ciTab.loadError")} onRetry={() => void ci.refetch()} />;
  } else {
    body = (
      <>
        {installations.length === 0 ? (
          <EmptyState icon="Workflow" title={t("ciTab.subtitle")} body={t("ciTab.empty")} />
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
            {installations.map((installation) => (
              <InstallationRow key={installation.id} installation={installation} agentVersion={agent.version} />
            ))}
          </ul>
        )}
        <section>
          <h3 style={sectionTitle}>{t("ciTab.historyTitle")}</h3>
          {ci.data.runs.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("ciTab.historyEmpty")}</p>
          ) : (
            <CiRunsTable runs={ci.data.runs} />
          )}
        </section>
      </>
    );
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>{t("ciTab.heading")}</h2>
        {active > 0 && (
          <Badge color="var(--text-primary)" bg="var(--ok-bg)" dot>
            {t("ciTab.activeBadge", { count: active })}
          </Badge>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {latest && (
            <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => setWizard({ repoId: latest.repo_id })}>
              {t("ciTab.updateConfig")}
            </Button>
          )}
          <Button kind="primary" size="sm" icon="Plus" onClick={() => setWizard({ repoId: null })}>
            {t("ciTab.addToCi")}
          </Button>
        </div>
      </div>

      <label style={{ display: "grid", gap: 8, maxWidth: 360 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>{t("ciTab.failOnLabel")}</span>
        <SelectInput
          value={failOn}
          options={FAIL_ON.map((v) => ({ value: v, label: tAgents(`config.ciFailOnOptions.${v}`) }))}
          onChange={(v) => update.mutate({ id: agent.id, patch: { ci_fail_on: v as CiFailOn } })}
        />
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{t("ciTab.failOnHint")}</span>
      </label>

      {body}

      {wizard && <ExportWizard agent={agent} initialRepoId={wizard.repoId} onClose={() => setWizard(null)} />}
    </div>
  );
}

function InstallationRow({ installation, agentVersion }: { installation: CiInstallation; agentVersion: number }) {
  const t = useTranslations("ci");
  const run = installation.last_run;
  const statusKey = run?.status === "no_findings" ? "noFindings" : run?.status;
  return (
    <li style={{ padding: "12px 14px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-elevated)" }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <Icon.GitBranch size={16} style={{ color: "var(--text-secondary)" }} />
        <span className="mono" style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{installation.repo}</span>
        <Badge icon="Workflow">{t(`exportWizard.targets.${installation.target_type}`)}</Badge>
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          {t("ciTab.versions", { workflow: installation.workflow_version, agent: installation.agent_version })}
        </span>
        {run ? (
          <Badge color="var(--text-primary)" bg={run.status === "failed" ? "var(--crit-bg)" : "var(--ok-bg)"} dot>
            {t(`runs.status.${statusKey}`)}
          </Badge>
        ) : installation.status === "pr_open" && installation.pr_url ? (
          <a href={installation.pr_url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: "var(--accent-text)" }}>
            {t("ciTab.prOpen")}
          </a>
        ) : (
          <Badge>{t(installation.status === "pr_open" ? "ciTab.prOpen" : "ciTab.manual")}</Badge>
        )}
        <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
          {formatRunTime(run?.ran_at ?? installation.installed_at)}
        </span>
      </div>
      {agentVersion > installation.agent_version && (
        <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-primary)" }}>{t("ciTab.outdated")}</div>
      )}
    </li>
  );
}
