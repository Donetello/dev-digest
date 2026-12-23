/* One location: what each agent concluded there, and its original findings. Text from agents is
   rendered as text or by `Markdown`. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { AgentColumn, Location, LocationTake, MultiAgentRun } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { lineLabel, severityColor } from "../../../../_components/finding-format";
import { usePrContext } from "../../../../_components/pr-context";
import { SeverityWord } from "../SeverityWord";
import { OriginalFinding } from "./OriginalFinding";
import { s } from "./styles";

export function LocationCard({
  location,
  run,
  onOpenFinding,
}: {
  location: Location;
  run: MultiAgentRun;
  onOpenFinding: (runId: string, findingId: string) => void;
}) {
  const t = useTranslations("multiAgent");
  const tReview = useTranslations("prReview");
  const { repoFullName, headSha } = usePrContext();
  const [open, setOpen] = React.useState(false);
  const fallbackName = tReview("reviewRun.agentFallback");
  const columnOf = new Map(run.columns.map((c) => [c.run_id, c]));
  const found = new Map(
    run.columns.flatMap((c) => (c.findings ?? []).map((f) => [f.id, { finding: f, column: c }] as const)),
  );
  const nameOf = (c: AgentColumn) => c.agent_name ?? fallbackName;
  const groups = location.groups
    .map((g) => g.finding_ids.flatMap((id) => found.get(id) ?? []))
    .filter((g) => g.length > 0);
  const count = groups.reduce((sum, g) => sum + g.length, 0);
  const place = `${location.file}:${lineLabel(location)}`;

  return (
    <article style={s.card} aria-label={`${place} ${location.title}`}>
      <header style={s.cardHead}>
        <Icon.Code size={14} aria-hidden />
        {repoFullName && headSha ? (
          <a
            className="mono"
            style={s.place}
            href={githubBlobUrl(repoFullName, headSha, location.file, location.start_line, location.end_line)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {place}
          </a>
        ) : (
          <span className="mono" style={s.place}>
            {place}
          </span>
        )}
        <h3 style={s.cardTitle}>{location.title}</h3>
        {location.is_conflict && <span style={s.conflict}>{t("conflicts.conflict")}</span>}
      </header>

      <ul style={s.cells}>
        {location.takes.map((take) => (
          <Take
            key={take.run_id}
            take={take}
            name={take.agent_name ?? fallbackName}
            column={columnOf.get(take.run_id)}
            titles={take.finding_ids.flatMap((id) => {
              const entry = found.get(id);
              return entry ? [{ id, title: entry.finding.title }] : [];
            })}
          />
        ))}
      </ul>

      {count > 0 && (
        <>
          <button type="button" aria-expanded={open} style={s.originals} onClick={() => setOpen((v) => !v)}>
            {open ? <Icon.ChevronDown size={14} aria-hidden /> : <Icon.ChevronRight size={14} aria-hidden />}
            {t("conflicts.originals", { count })}
          </button>
          {open &&
            groups.map((group) => (
              <div key={group[0]!.finding.id} style={s.group}>
                {group.length > 1 && (
                  <h4 style={s.groupTitle}>
                    {t("conflicts.similar", {
                      agents: run.columns
                        .filter((c) => group.some((e) => e.column.run_id === c.run_id))
                        .map(nameOf)
                        .join(", "),
                    })}
                  </h4>
                )}
                {group.map(({ finding, column }) => (
                  <OriginalFinding
                    key={finding.id}
                    finding={finding}
                    agentName={nameOf(column)}
                    onOpen={() => onOpenFinding(column.run_id, finding.id)}
                  />
                ))}
              </div>
            ))}
        </>
      )}
    </article>
  );
}

/** The reason an agent has no result, from its column. */
function noResultKey(column: AgentColumn | undefined) {
  if (column?.status === "failed") return "conflicts.noResultFailed" as const;
  if (column?.status === "cancelled") return "conflicts.noResultCancelled" as const;
  return "conflicts.noResultDeleted" as const;
}

function Take({
  take,
  name,
  column,
  titles,
}: {
  take: LocationTake;
  name: string;
  column: AgentColumn | undefined;
  titles: { id: string; title: string }[];
}) {
  const t = useTranslations("multiAgent");
  const flagged = take.state === "flagged" && take.severity;

  return (
    <li style={s.cell}>
      <div style={s.agent}>{name}</div>
      <div style={s.conclusion}>
        <span aria-hidden style={s.dot(flagged ? severityColor(take.severity!) : "var(--border-strong)")} />
        {flagged ? (
          <SeverityWord severity={take.severity!} />
        ) : (
          <span style={s.quiet}>
            {take.state === "did_not_flag"
              ? t("conflicts.didNotFlag")
              : take.state === "running"
                ? t("conflicts.stillRunning")
                : t(noResultKey(column))}
          </span>
        )}
      </div>
      {titles.map((f) => (
        <div key={f.id} style={s.takeTitle}>
          {f.title}
        </div>
      ))}
    </li>
  );
}
