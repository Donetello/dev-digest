/* FindingCard — ported from findings.jsx (createElement → TSX).
   Severity icon+label, category, file:line, confidence, markdown rationale +
   suggestion, accept/dismiss actions. Accept/dismiss reflect persisted
   timestamps. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import {
  Icon,
  SeverityBadge,
  CategoryTag,
  MonoLink,
  ConfidenceNum,
  Badge,
  Button,
  Markdown,
  type Severity,
  type Category,
} from "@devdigest/ui";
import type { FindingRecord, FindingActionKind } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { lineLabel, severityColor } from "../finding-format";
import { usePrContext } from "../pr-context";
import { CaseFromFindingDialog } from "../CaseFromFindingDialog/CaseFromFindingDialog";
import { s } from "./styles";
import { STATUS_BADGE } from "./constants";

export function FindingCard({
  f,
  focused,
  defaultExpanded,
  onAction,
  pending,
  learn,
}: {
  f: FindingRecord;
  focused?: boolean;
  defaultExpanded?: boolean;
  onAction?: (action: FindingActionKind, reply?: string) => void;
  pending?: boolean;
  /** The Learn action; without it the card has none. */
  learn?: { learned: boolean; pending: boolean; onLearn: () => void };
}) {
  const t = useTranslations("prReview");
  // owner/repo + head sha — used to deep-link the finding's file:line to GitHub.
  const { repoFullName, headSha } = usePrContext();
  const [expanded, setExpanded] = React.useState(defaultExpanded ?? false);
  const [evalOpen, setEvalOpen] = React.useState(false);
  const [hintShown, setHintShown] = React.useState(false);
  const hintId = React.useId();
  const sevColor = severityColor(f.severity);
  const fileHref =
    repoFullName && headSha
      ? githubBlobUrl(repoFullName, headSha, f.file, f.start_line, f.end_line)
      : undefined;
  const accepted = !!f.accepted_at;
  const dismissed = !!f.dismissed_at;
  const decided = accepted || dismissed;
  const muted = decided;
  const status = accepted ? STATUS_BADGE.accepted : dismissed ? STATUS_BADGE.dismissed : null;

  return (
    <div data-finding-id={f.id} style={s.card(!!focused, sevColor, muted, dismissed)}>
      <div onClick={() => setExpanded((e) => !e)} style={s.header}>
        <div style={s.badgeWrap}>
          <SeverityBadge severity={f.severity as Severity} compact />
        </div>
        <div style={s.headerMain}>
          <div style={s.titleRow}>
            <span style={s.title(muted, accepted)}>{f.title}</span>
            <CategoryTag category={f.category as Category} />
            {status && (
              <Badge color={status.c} bg={status.bg} icon={status.icon}>
                {t(status.labelKey)}
              </Badge>
            )}
          </div>
          <div style={s.metaRow}>
            <MonoLink href={fileHref}>
              {f.file}:{lineLabel(f)}
            </MonoLink>
            <ConfidenceNum value={f.confidence} />
          </div>
        </div>
        {/* No handler of its own: its press bubbles to the header, which toggles. */}
        <button type="button" aria-label={t("finding.toggle", { title: f.title })} aria-expanded={expanded} style={s.chevronButton}>
          <Icon.ChevronDown size={16} style={s.chevron(expanded)} />
        </button>
      </div>

      {expanded && (
        <div style={s.body}>
          <div style={s.prose}>
            <Markdown>{f.rationale}</Markdown>
          </div>
          {f.suggestion && (
            <div style={s.suggestionWrap}>
              <div style={s.suggestionLabel}>{t("finding.suggestedFix")}</div>
              <div style={s.prose}>
                <Markdown>{f.suggestion}</Markdown>
              </div>
            </div>
          )}

          <div style={s.actions}>
            <Button
              kind="secondary"
              size="sm"
              icon="Check"
              disabled={pending}
              active={accepted}
              onClick={() => onAction?.("accept")}
            >
              {t("finding.accept")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              icon="X"
              disabled={pending}
              active={dismissed}
              onClick={() => onAction?.("dismiss")}
            >
              {t("finding.dismiss")}
            </Button>
            {learn && (
              <Button
                kind="secondary"
                size="sm"
                icon={learn.pending ? undefined : learn.learned ? "Check" : "Brain"}
                // aria-disabled, not disabled or loading: the button keeps the keyboard focus
                aria-disabled={learn.pending || learn.learned}
                aria-busy={learn.pending}
                style={learn.pending || learn.learned ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
                onClick={() => {
                  if (!learn.pending && !learn.learned) learn.onLearn();
                }}
              >
                {learn.pending && (
                  <Icon.RefreshCw size={14} aria-hidden style={{ animation: "ddspin 1s linear infinite" }} />
                )}
                {learn.learned ? t("finding.learned") : t("finding.learn")}
              </Button>
            )}
            {/* Hover goes on the wrapper: the kit's Button owns its own mouse handlers. */}
            <span onMouseEnter={() => setHintShown(true)} onMouseLeave={() => setHintShown(false)}>
              <Button
                kind="secondary"
                size="sm"
                icon="FlaskConical"
                // aria-disabled, not disabled: the button keeps keyboard focus, so its hint can be read
                aria-disabled={!decided}
                aria-describedby={decided ? undefined : hintId}
                style={decided ? undefined : { opacity: 0.6, cursor: "not-allowed" }}
                onFocus={() => setHintShown(true)}
                onBlur={() => setHintShown(false)}
                onClick={() => {
                  if (decided) setEvalOpen(true);
                }}
              >
                {t("finding.turnIntoEval")}
              </Button>
            </span>
            {!decided && (
              <span id={hintId} style={{ ...s.hint, display: hintShown ? "inline" : "none" }}>
                {t("finding.turnIntoEvalHint")}
              </span>
            )}
          </div>
          {learn?.learned && (
            <div style={{ ...s.hint, marginTop: 8 }}>
              {t("finding.learnedNote")}
            </div>
          )}
        </div>
      )}
      {/* Portalled to document.body: the card dims when decided, and a dialog inside it would dim too. */}
      {evalOpen &&
        createPortal(<CaseFromFindingDialog findingId={f.id} onClose={() => setEvalOpen(false)} />, document.body)}
    </div>
  );
}
