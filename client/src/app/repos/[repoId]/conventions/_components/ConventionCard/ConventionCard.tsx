/* ConventionCard — one extracted rule: text (editable), decision buttons, evidence, confidence. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, ProgressBar } from "@devdigest/ui";
import type { ConventionCandidate, ConventionDecision } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { decisionOf, evidenceLabel } from "../../helpers";
import { s } from "./styles";

export function ConventionCard({
  candidate,
  repo,
  onDecide,
  onSaveRule,
  busy,
}: {
  candidate: ConventionCandidate;
  repo: { full_name: string; default_branch: string } | null;
  onDecide: (decision: ConventionDecision) => void;
  /** Resolves when saved (the editor closes); rejects to keep the editor open. */
  onSaveRule: (rule: string) => Promise<void>;
  busy: boolean;
}) {
  const t = useTranslations("conventions.card");
  const decision = decisionOf(candidate);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(candidate.rule);

  const canSave = draft.trim().length > 0 && draft.trim() !== candidate.rule && !busy;
  const pct = Math.round(candidate.confidence * 100);
  const href = repo
    ? githubBlobUrl(
        repo.full_name,
        repo.default_branch,
        candidate.evidence_path,
        candidate.evidence_start_line ?? undefined,
        candidate.evidence_end_line ?? undefined,
      )
    : null;

  const startEdit = () => {
    setDraft(candidate.rule);
    setEditing(true);
  };
  const save = async () => {
    try {
      await onSaveRule(draft.trim());
      setEditing(false);
    } catch {
      // The parent reports the failure; keep the editor open with the typed text.
    }
  };
  const toggle = (target: "accepted" | "rejected") => onDecide(decision === target ? "pending" : target);

  return (
    <div style={s.card(decision)}>
      <div style={s.top}>
        <div style={s.ruleWrap}>
          {editing ? (
            <>
              <textarea
                aria-label={t("editRule")}
                style={s.textarea}
                value={draft}
                maxLength={500}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div style={s.editActions}>
                <Button kind="primary" size="sm" onClick={save} disabled={!canSave}>
                  {t("save")}
                </Button>
                <Button kind="secondary" size="sm" onClick={() => setEditing(false)}>
                  {t("cancel")}
                </Button>
              </div>
            </>
          ) : (
            <div style={s.rule}>
              {candidate.rule}
              <button type="button" aria-label={t("edit")} style={s.editBtn} onClick={startEdit} disabled={busy}>
                <Icon.Edit size={13} />
              </button>
            </div>
          )}
        </div>
        <div style={s.actions}>
          <Button
            kind={decision === "accepted" ? "primary" : "secondary"}
            size="sm"
            icon="Check"
            aria-pressed={decision === "accepted"}
            disabled={busy}
            onClick={() => toggle("accepted")}
          >
            {t("accept")}
          </Button>
          <Button
            kind="secondary"
            size="sm"
            icon="X"
            aria-pressed={decision === "rejected"}
            style={s.reject(decision === "rejected")}
            disabled={busy}
            onClick={() => toggle("rejected")}
          >
            {t("reject")}
          </Button>
        </div>
      </div>

      <div style={s.meta}>
        {candidate.category && <span style={s.chip}>{candidate.category}</span>}
        {decision === "accepted" && (
          <Badge color="var(--ok, #3fb950)" bg="var(--ok-bg, rgba(63,185,80,.14))">
            {t("decisionAccepted")}
          </Badge>
        )}
        {decision === "rejected" && <Badge>{t("decisionRejected")}</Badge>}
      </div>

      <div style={s.evidence}>
        <div className="mono" style={s.evidenceHead}>
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" style={s.link}>
              {evidenceLabel(candidate)}
            </a>
          ) : (
            <span>{evidenceLabel(candidate)}</span>
          )}
        </div>
        <pre className="mono" style={s.pre}>
          {candidate.evidence_snippet}
        </pre>
      </div>

      <div style={s.confidence}>
        <div style={s.bar}>
          <ProgressBar value={pct} height={4} />
        </div>
        <span>{t("confidencePct", { pct })}</span>
      </div>
    </div>
  );
}
