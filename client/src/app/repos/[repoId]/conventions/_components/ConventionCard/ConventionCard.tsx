/* ConventionCard — one extracted rule: text (editable), decision buttons, evidence, confidence. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, ProgressBar } from "@devdigest/ui";
import type { ConventionCandidate, ConventionDecision } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { decisionOf, evidenceLabel } from "../../helpers";
import { s } from "./styles";

/** At or above this the confidence bar is green, below it amber (as in the design). */
const HIGH_CONFIDENCE_PCT = 85;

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
  const [copied, setCopied] = React.useState(false);

  const canSave = draft.trim().length > 0 && draft.trim() !== candidate.rule && !busy;
  const pct = Math.round(candidate.confidence * 100);
  const accepted = decision === "accepted";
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
  const copy = () => {
    void navigator.clipboard?.writeText(candidate.evidence_snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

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
              {/* Clicking the text edits it too (mouse shortcut); the pencil button is the keyboard path. */}
              <span style={s.ruleText} onClick={busy ? undefined : startEdit}>
                {candidate.rule}
              </span>
              <button type="button" aria-label={t("edit")} style={s.editBtn} onClick={startEdit} disabled={busy}>
                <Icon.Edit size={13} />
              </button>
            </div>
          )}

          {(candidate.category || decision === "rejected") && (
            <div style={s.meta}>
              {candidate.category && <span style={s.chip}>{candidate.category}</span>}
              {decision === "rejected" && <Badge>{t("decisionRejected")}</Badge>}
            </div>
          )}

          <div style={s.evidence}>
            <div className="mono" style={s.evidenceHead}>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" style={s.link}>
                  {evidenceLabel(candidate)}
                  <span style={s.github}>
                    {t("github")} <Icon.ExternalLink size={11} />
                  </span>
                </a>
              ) : (
                <span>{evidenceLabel(candidate)}</span>
              )}
              <button type="button" aria-label={copied ? t("copied") : t("copy")} title={t("copy")} style={s.copyBtn} onClick={copy}>
                {copied ? <Icon.Check size={12} /> : <Icon.Copy size={12} />}
              </button>
            </div>
            <pre className="mono" style={s.pre}>
              {candidate.evidence_snippet}
            </pre>
          </div>

          <div style={s.confidence}>
            <span>{t("confidence")}</span>
            <div style={s.bar}>
              <ProgressBar value={pct} height={5} color={pct >= HIGH_CONFIDENCE_PCT ? "var(--ok)" : "var(--warn)"} />
            </div>
            <span className="mono tnum" style={s.pct}>
              {t("pct", { pct })}
            </span>
          </div>
        </div>

        <div style={s.actions}>
          <Button
            kind={accepted ? "primary" : "secondary"}
            size="sm"
            icon={accepted ? "Check" : "Plus"}
            full
            aria-pressed={accepted}
            disabled={busy}
            onClick={() => toggle("accepted")}
          >
            {accepted ? t("accepted") : t("accept")}
          </Button>
          <Button
            kind="ghost"
            size="sm"
            icon="X"
            full
            aria-pressed={decision === "rejected"}
            style={s.reject(decision === "rejected")}
            disabled={busy}
            onClick={() => toggle("rejected")}
          >
            {t("reject")}
          </Button>
        </div>
      </div>
    </div>
  );
}
