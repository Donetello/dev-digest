/* FileLink — a file of the tour on GitHub, at the commit of the tour, in a new tab (AC-6). */
import React from "react";
import type { OnboardingTour } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";

/** What every card needs to build a link. */
export interface CardProps {
  tour: OnboardingTour;
  repoFullName: string;
}

interface FileLinkProps {
  repoFullName: string;
  commit: string;
  path: string;
  line?: number | null;
  style?: React.CSSProperties;
  className?: string;
  /** Accessible name when the text is shorter than the target (a button "Open"). */
  label?: string;
  children?: React.ReactNode;
}

export function FileLink({ repoFullName, commit, path, line, style, className, label, children }: FileLinkProps) {
  return (
    <a
      href={githubBlobUrl(repoFullName, commit, path, line ?? undefined)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={className}
      style={style}
    >
      {children ?? path}
    </a>
  );
}
