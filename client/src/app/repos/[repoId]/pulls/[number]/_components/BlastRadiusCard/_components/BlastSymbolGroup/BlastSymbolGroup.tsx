/* BlastSymbolGroup — one changed symbol: a collapsible row with its callers (file:line links),
   then HTTP endpoints (blue chips) and cron jobs (amber chips) in separate rows. Names come from the
   scanned repo — rendered as text only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, MonoLink } from "@devdigest/ui";
import type { DownstreamImpact } from "@devdigest/shared";
import { s } from "./styles";

interface BlastSymbolGroupProps {
  group: DownstreamImpact;
  expanded: boolean;
  onToggle: () => void;
  /** GitHub link for a caller line, or null when it can't be built (the row is then plain text). */
  hrefFor: (file: string, line: number) => string | null;
}

export function BlastSymbolGroup({ group, expanded, onToggle, hrefFor }: BlastSymbolGroupProps) {
  const t = useTranslations("blast");
  const Chevron = expanded ? Icon.ChevronDown : Icon.ChevronRight;
  const label = `${group.symbol}()`;

  return (
    <div style={s.wrap}>
      <button
        type="button"
        style={s.header}
        aria-expanded={expanded}
        aria-label={t(expanded ? "collapse" : "expand", { symbol: group.symbol })}
        onClick={onToggle}
      >
        <Chevron size={14} />
        <Icon.Code size={13} />
        <span className="mono" style={s.symbol}>
          {label}
        </span>
        <span style={s.count}>{t("callerCount", { count: group.callers.length })}</span>
      </button>

      {expanded && (
        <div style={s.body}>
          <ul style={s.callers}>
            {group.callers.map((c) => {
              const href = hrefFor(c.file, c.line);
              const text = `${c.file}:${c.line}`;
              return (
                <li key={`${c.file}:${c.line}`} style={s.caller}>
                  <Icon.CornerDownRight size={12} />
                  {href ? (
                    <span title={t("openOnGithub", { file: c.file, line: c.line })}>
                      <MonoLink href={href}>{text}</MonoLink>
                    </span>
                  ) : (
                    <span className="mono">{text}</span>
                  )}
                </li>
              );
            })}
          </ul>

          {group.endpoints_affected.length > 0 && (
            <div style={s.chipRow} aria-label={t("endpointsLabel")} role="group">
              {group.endpoints_affected.map((e) => (
                <Badge key={e} mono icon="Globe" color="var(--accent-text)" bg="var(--accent-bg)">
                  {e}
                </Badge>
              ))}
            </div>
          )}
          {group.crons_affected.length > 0 && (
            <div style={s.chipRow} aria-label={t("cronsLabel")} role="group">
              {group.crons_affected.map((c) => (
                <Badge key={c} mono icon="Clock" color="var(--warn)" bg="var(--warn-bg)">
                  {c}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
