/* TourNotices — the notices between the header and the cards (ui.md section 3): the state of the clone, the last
   failure, a skeleton, an old tour, partial coverage, the file-name basis. Each has an icon and text, never only
   a colour. A button that cannot be pressed is `aria-disabled` and keeps the focus. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import type { OnboardingTourState } from "@devdigest/shared";
import type { TourNotice } from "../../tour-texts";
import { s } from "./styles";

export interface ResyncControl {
  /** The index state is known: only then the hook has an old `updatedAt` to compare with. */
  ready: boolean;
  running: boolean;
  timedOut: boolean;
  finished: boolean;
  onStart: () => void;
}

interface TourNoticesProps {
  repoFullName: string;
  state: OnboardingTourState;
  notices: TourNotice[];
  resync: ResyncControl;
  onCloneAgain: () => void;
}

function NoticeRow({ icon, badge, children }: { icon: "Info" | "AlertTriangle"; badge?: string; children: React.ReactNode }) {
  const NoticeIcon = Icon[icon];
  return (
    <li style={s.item}>
      <span aria-hidden="true" style={s.icon}>
        <NoticeIcon size={16} />
      </span>
      {badge && <span style={s.badge}>{badge}</span>}
      <div style={s.body}>{children}</div>
    </li>
  );
}

export function TourNotices({ repoFullName, state, notices, resync, onCloneAgain }: TourNoticesProps) {
  const t = useTranslations("onboardingTour");
  const cloneProblem = state.tour && state.repo_state !== "ready" ? state.repo_state : null;
  const resyncBlocked = !resync.ready || resync.running;

  return (
    <div style={s.wrap}>
      {cloneProblem && (
        <ul style={s.list}>
          <NoticeRow icon="AlertTriangle">
            <strong>{t(cloneProblem === "cloning" ? "states.cloning.title" : "states.cloneFailed.title")}</strong>{" "}
            {cloneProblem === "cloning" ? t("states.cloning.body") : t("states.cloneFailed.body", { name: repoFullName })}
            {cloneProblem === "clone_failed" && (
              <span style={s.action}>
                <Button kind="secondary" size="sm" onClick={onCloneAgain}>
                  {t("states.cloneFailed.cta")}
                </Button>
              </span>
            )}
          </NoticeRow>
        </ul>
      )}
      <ul style={s.list}>
        {notices.map((n) => (
          <NoticeRow key={n.id} icon={n.id === "failure" || n.id === "skeleton" ? "AlertTriangle" : "Info"} badge={n.badge}>
            {n.text}
            {n.action === "resync" && (
              <span style={s.action}>
                {/* The region is there before the label changes, so that a screen reader says "Resyncing…". */}
                <span role="status" style={{ display: "inline-flex" }}>
                  <Button
                    kind="secondary"
                    size="sm"
                    icon="RefreshCw"
                    aria-disabled={resyncBlocked || undefined}
                    onClick={() => {
                      if (!resyncBlocked) resync.onStart();
                    }}
                  >
                    {resync.running ? t("notices.resyncing") : t("notices.resync")}
                  </Button>
                </span>
              </span>
            )}
            {n.action === "settings" && (
              <Link href="/settings/api-keys" style={s.link}>
                {t("notices.openSettings")}
              </Link>
            )}
          </NoticeRow>
        ))}
      </ul>
      <p role="status" style={s.status}>
        {resync.finished ? t("notices.resyncDone") : resync.timedOut ? t("notices.resyncTimeout") : ""}
      </p>
    </div>
  );
}
