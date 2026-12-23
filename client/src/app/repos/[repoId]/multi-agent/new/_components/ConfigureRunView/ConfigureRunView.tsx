/* Configure run — /repos/:repoId/multi-agent/new?pr=<number>&agents=<id,id> (ui.md, section 2):
   choose a PR, then the agents, and start one multi-agent run. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { MULTI_AGENT_MAX } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { usePullDetail, usePulls } from "@/lib/hooks/core";
import { useStartMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useRepoNotFound } from "@/lib/repo-context";
import { SelectionTotals, StartError, useAgentSelection } from "../../../../_components/AgentSelection";
import { PrSelect } from "../PrSelect";
import { PreviousRuns } from "../PreviousRuns";
import { AgentRows } from "./AgentRows";
import { s } from "./styles";

export function ConfigureRunView({ repoId }: { repoId: string }) {
  const t = useTranslations("multiAgent");
  const router = useRouter();
  const search = useSearchParams();
  const repoNotFound = useRepoNotFound(repoId);
  const pulls = usePulls(repoId);
  // The address values are only compared with loaded data.
  const prParam = search.get("pr");
  const pr = pulls.data?.find((p) => String(p.number) === prParam) ?? null;
  const prId = pr?.id ?? null;
  // Asking for the details makes the server store the PR's current files (AC-7).
  const detail = usePullDetail(prId);
  const selection = useAgentSelection(search.get("agents")?.split(","));
  const start = useStartMultiAgentRun();
  const sending = React.useRef(false);

  const { agents, estimates, checked, blocked } = selection;
  const list = agents.data;
  const hasDiff = !!detail.data?.files.some((f) => !!f.patch);
  const starting = start.isPending || start.isSuccess;
  const inactive = !prId || !hasDiff || !list || blocked !== null || starting;
  const enabled = (list ?? []).filter((a) => a.enabled);
  const allChecked = enabled.length > 0 && enabled.every((a) => checked.includes(a.id));

  const choosePr = (number: number) => {
    start.reset();
    const sp = new URLSearchParams(search.toString());
    sp.set("pr", String(number));
    router.replace(`/repos/${repoId}/multi-agent/new?${sp.toString()}`);
  };

  const run = async () => {
    // The ref catches a second press that arrives before the pending state is rendered.
    if (inactive || sending.current) return;
    sending.current = true;
    try {
      const res = await start.mutateAsync({ prId: prId!, agentIds: checked });
      router.push(`/repos/${repoId}/multi-agent/${res.id}`);
    } catch {
      sending.current = false; // shown by <StartError>
    }
  };

  const crumb = [
    { label: t("crumb"), href: `/repos/${repoId}/multi-agent` },
    { label: t("configure.crumb") },
  ];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const agentStep = () => {
    if (agents.isLoading) {
      return (
        <>
          <span role="status" style={s.muted}>
            {t("picker.loading")}
          </span>
          <Skeleton height={56} />
          <Skeleton height={56} />
        </>
      );
    }
    if (!list) {
      return (
        <div style={s.block}>
          <span role="alert">{t("picker.loadError")}</span>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => agents.refetch()}>
            {t("picker.retry")}
          </Button>
        </div>
      );
    }
    if (list.length === 0) {
      return (
        <div style={s.block}>
          <span>{t("configure.enableTitle")}</span>
          <Button kind="secondary" size="sm" icon="Cpu" onClick={() => router.push("/agents")}>
            {t("configure.goAgents")}
          </Button>
        </div>
      );
    }
    return (
      <AgentRows
        agents={list}
        estimates={estimates.data}
        checked={checked}
        locked={starting}
        onToggle={selection.toggle}
      />
    );
  };

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <h1 style={s.h1}>{t("configure.title")}</h1>
        <p style={s.intro}>{t("configure.intro")}</p>

        <section style={s.step}>
          <div style={s.stepHead}>
            <span style={s.stepNumber(false)}>1</span>
            <h2 style={s.stepTitle(false)}>{t("configure.stepPr")}</h2>
          </div>
          <div style={s.stepBody}>
            {pulls.data ? (
              pulls.data.length === 0 ? (
                <EmptyState icon="GitPullRequest" title={t("configure.noPrsTitle")} body={t("configure.noPrsBody")} />
              ) : (
                <PrSelect pulls={pulls.data} value={pr} onChange={choosePr} disabled={starting} />
              )
            ) : pulls.isError ? (
              <ErrorState title={t("configure.prsError")} onRetry={() => pulls.refetch()} />
            ) : (
              <>
                <span role="status" style={s.muted}>
                  {t("configure.prsLoading")}
                </span>
                <Skeleton height={38} />
              </>
            )}
          </div>
        </section>

        <section style={s.step}>
          <div style={s.stepHead}>
            <span style={s.stepNumber(!pr)}>2</span>
            <h2 style={s.stepTitle(!pr)}>{t("configure.stepAgents")}</h2>
            {pr && enabled.length > 0 && (
              <button
                type="button"
                style={s.textButton}
                disabled={starting}
                onClick={allChecked ? selection.clear : selection.selectAll}
              >
                {allChecked ? t("configure.clear") : t("configure.selectAll")}
              </button>
            )}
          </div>
          <div style={s.stepBody}>
            {pr ? (
              agentStep()
            ) : (
              <div style={s.muted}>
                <div style={{ fontWeight: 600 }}>{t("configure.pickFirst")}</div>
                <div>{t("configure.pickFirstBody")}</div>
              </div>
            )}

            {detail.isLoading && prId && (
              <span role="status" style={s.muted}>
                {t("configure.loadingPr")}
              </span>
            )}
            {prId && !detail.data && detail.isError && (
              <div style={s.block}>
                <span role="alert">{t("configure.prError")}</span>
                <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => detail.refetch()}>
                  {t("picker.retry")}
                </Button>
              </div>
            )}
            {prId && detail.data && !hasDiff && (
              <div style={{ fontSize: 13 }}>
                <div style={{ fontWeight: 600 }}>{t("noDiff.title")}</div>
                <div style={s.muted}>{t("noDiff.body")}</div>
              </div>
            )}
            {pr && list && list.length > 0 && blocked && (
              <span role="status" style={s.muted}>
                {blocked === "none" ? t("selection.chooseOne") : t("selection.chooseMax", { max: MULTI_AGENT_MAX })}
              </span>
            )}

            <div style={s.runRow}>
              {/* aria-disabled, not disabled: the button keeps the focus while the start is sent. */}
              <Button
                kind="primary"
                icon={starting ? undefined : "Play"}
                aria-disabled={inactive}
                aria-busy={starting}
                onClick={run}
                style={inactive ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
              >
                {starting && <Icon.RefreshCw size={15} style={{ animation: "ddspin 1s linear infinite" }} />}
                {pr ? t("picker.run", { count: checked.length }) : t("configure.run")}
              </Button>
              {pr && list && <SelectionTotals checkedIds={checked} estimates={estimates.data} />}
              <StartError repoId={repoId} error={start.error} />
            </div>

            {prId && <PreviousRuns repoId={repoId} prId={prId} />}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
