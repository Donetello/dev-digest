/* TourHeader — the title, the line about the files, the usage line and the three buttons (ui.md section 1).
   A button that cannot be pressed is `aria-disabled`, so that it keeps the keyboard focus. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { OnboardingTourState } from "@devdigest/shared";
import type { CopyState } from "../useCopy";
import { sourceLine, usageLine } from "../../tour-texts";
import { s } from "./styles";

interface TourHeaderProps {
  repoFullName: string;
  state: OnboardingTourState;
  /** Regenerate is pressed. */
  onRegenerate: () => void;
  /** Regenerate cannot be pressed (a generation runs, or there is no clone). */
  regenerateBlocked: boolean;
  onShare: () => void;
  shareState: CopyState;
  onCopyMarkdown: () => void;
  markdownState: CopyState;
}

/** The note beside a copy button: nothing, the success text or the refusal. */
function note(state: CopyState, done: string, failed: string): string {
  return state === "copied" ? done : state === "failed" ? failed : "";
}

export function TourHeader(props: TourHeaderProps) {
  const t = useTranslations("onboardingTour");
  const { repoFullName, state, regenerateBlocked, shareState, markdownState } = props;
  const name = repoFullName.split("/").pop() ?? repoFullName;
  const failed = t("header.copyFailed");

  return (
    <header style={s.header}>
      <h1 style={s.title}>
        {t.rich("header.title", {
          name,
          repo: (chunks) => (
            <span className="mono" style={s.name}>
              {chunks}
            </span>
          ),
        })}
      </h1>
      {state.tour && <p style={s.line}>{sourceLine(state.tour, t)}</p>}
      {state.tour && state.last_generation && <p style={s.line}>{usageLine(state.last_generation, t)}</p>}
      {state.tour && <div style={s.actions}>
        <span style={s.action}>
          {/* The region is there before the label changes, so that a screen reader says "Regenerating…". */}
          <span role="status" style={{ display: "inline-flex" }}>
            <Button
              kind="secondary"
              icon="RefreshCw"
              aria-disabled={regenerateBlocked || undefined}
              onClick={() => {
                if (!regenerateBlocked) props.onRegenerate();
              }}
            >
              {state.generating ? t("header.regenerating") : t("header.regenerate")}
            </Button>
          </span>
        </span>
        <span style={s.action}>
          <Button kind="secondary" icon="Link" onClick={props.onShare}>
            {t("header.shareLink")}
          </Button>
          <span role="status" style={s.note}>
            {note(shareState, t("header.linkCopied"), failed)}
          </span>
        </span>
        <span style={s.action}>
          <Button kind="secondary" icon="Copy" onClick={props.onCopyMarkdown}>
            {t("header.copyMarkdown")}
          </Button>
          <span role="status" style={s.note}>
            {note(markdownState, t("header.markdownCopied"), failed)}
          </span>
        </span>
      </div>}
    </header>
  );
}
