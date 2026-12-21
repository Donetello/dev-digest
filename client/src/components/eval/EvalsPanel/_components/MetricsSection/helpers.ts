/* MetricsSection/helpers — the one-line summary of the latest done full run. The text of every part comes
   from next-intl (`t`), passed in by the component. */
import type { AgentListItem, EvalRun } from "@devdigest/shared";
import { formatRunTime, formatUsd } from "../../../helpers";
import type { EvalsPanelOwner } from "../../types";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function summaryLine(
  t: Translate,
  run: EvalRun,
  owner: EvalsPanelOwner,
  agentList: readonly AgentListItem[],
): string {
  const host = agentList.find((a) => a.id === run.host_agent_id);
  return [
    ...(owner.kind === "skill"
      ? [
          t("evalsTab.summary.skillHost", {
            skill: run.skill_version ?? owner.version ?? 0,
            host: host?.name ?? "—",
            version: run.agent_version,
          }),
        ]
      : []),
    t("evalsTab.summary.dataset", { count: run.dataset_version }),
    ...(owner.kind === "agent" ? [t("evalsTab.summary.agent", { count: run.agent_version })] : []),
    run.model,
    t("evalsTab.summary.trials", { count: run.trials }),
    formatUsd(run.cost_usd),
    formatRunTime(run.started_at),
    t("evalsTab.summary.invalid", { count: run.invalid_citations }),
    t("evalsTab.summary.unlabelled", { count: run.unlabelled }),
  ].join(" · ");
}
