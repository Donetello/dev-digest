/* ConventionsView — /repos/:repoId/conventions. Scan the repo, accept / reject / edit the
   candidates, and turn the accepted ones into a skill through a modal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { ConventionDecision } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { formatWhen } from "@/lib/format-date";
import { useConventions, useExtractConventions, useUpdateConvention } from "@/lib/hooks/conventions";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { decisionOf } from "../../helpers";
import { ConventionCard } from "../ConventionCard";
import { CreateSkillModal } from "../CreateSkillModal";
import { s } from "./styles";

const SKELETON_ROWS = 3;

export function ConventionsView({ repoId }: { repoId: string }) {
  const t = useTranslations("conventions.page");
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const list = useConventions(repoId);
  const extract = useExtractConventions(repoId);
  const update = useUpdateConvention(repoId);
  const toast = useToast();
  const [pendingIds, setPendingIds] = React.useState<ReadonlySet<string>>(new Set());
  const [modalOpen, setModalOpen] = React.useState(false);

  const repoName = activeRepo?.full_name ?? t("repoFallback");
  const crumb = [{ label: t("crumbLab") }, { label: repoName, mono: true }, { label: t("crumbConventions") }];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const candidates = list.data?.candidates ?? [];
  const accepted = candidates.filter((c) => decisionOf(c) === "accepted");
  const scanning = extract.isPending;
  const run = () => extract.mutate();
  // A scan replaces the rows, so decisions are blocked while it runs.
  const isBusy = (id: string) => scanning || pendingIds.has(id);

  const patch = (id: string, body: { decision?: ConventionDecision; rule?: string }) => {
    setPendingIds((p) => new Set(p).add(id));
    return update
      .mutateAsync({ id, patch: body })
      .then(() => undefined)
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t("updateFailed"));
        throw err;
      })
      .finally(() =>
        setPendingIds((p) => {
          const next = new Set(p);
          next.delete(id);
          return next;
        }),
      );
  };

  const lastScan = list.data?.last_scan_at;

  return (
    <AppShell crumb={crumb}>
      <div style={s.header}>
        <div>
          <h1 style={s.title}>
            {t("headingPrefix")}
            <span className="mono">{repoName}</span>
          </h1>
          <p style={s.subtitle}>{t("subtitle")}</p>
          {candidates.length > 0 && (
            <p style={s.count}>
              {t("candidateCount", { count: candidates.length })}
              {lastScan ? ` · ${t("lastScan", { when: formatWhen(lastScan) })}` : ""}
            </p>
          )}
        </div>
        <div style={s.actions}>
          {candidates.length > 0 && (
            <span style={s.counter}>{t("acceptedCount", { accepted: accepted.length, total: candidates.length })}</span>
          )}
          <Button kind="secondary" icon="RefreshCw" onClick={run} loading={scanning}>
            {scanning ? t("scanning") : t("rescan")}
          </Button>
          <Button kind="primary" icon="Sparkles" disabled={accepted.length === 0} onClick={() => setModalOpen(true)}>
            {t("createSkill")}
          </Button>
        </div>
      </div>

      {!scanning && extract.data?.scan?.kept === 0 && (
        <p role="status" style={s.scanNote}>
          {t("scanNothingKept", { proposed: extract.data.scan.proposed })}
        </p>
      )}

      {extract.isError && (
        <div style={s.errorBox}>
          <ErrorState
            title={t("extractionFailed")}
            body={extract.error.message}
          />
        </div>
      )}

      {list.isLoading ? (
        <div style={s.list}>
          {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
            <Skeleton key={i} height={120} />
          ))}
        </div>
      ) : list.isError ? (
        <ErrorState title={t("loadError")} body={list.error.message} onRetry={() => list.refetch()} />
      ) : candidates.length === 0 ? (
        scanning ? (
          <div style={s.list}>
            {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
              <Skeleton key={i} height={120} />
            ))}
          </div>
        ) : (
          <EmptyState icon="Sparkles" title={t("empty.title")} body={t("empty.body")} cta={t("empty.cta")} onCta={run} />
        )
      ) : (
        <div style={s.list}>
          {candidates.map((c) => (
            <ConventionCard
              key={c.id}
              candidate={c}
              repo={activeRepo ? { full_name: activeRepo.full_name, default_branch: activeRepo.default_branch } : null}
              busy={isBusy(c.id)}
              onDecide={(decision) => void patch(c.id, { decision }).catch(() => {})}
              onSaveRule={(rule) => patch(c.id, { rule })}
            />
          ))}
        </div>
      )}

      {modalOpen && (
        <CreateSkillModal repoFullName={repoName} accepted={accepted} onClose={() => setModalOpen(false)} />
      )}
    </AppShell>
  );
}
