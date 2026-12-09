/* VersionsTab — body history of a skill: current version on top, older ones
   with Diff (against the current body) and Restore (adds a new version). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { SkillDetail, SkillVersion } from "@devdigest/shared";
import { formatDay } from "@/lib/format-date";
import { useRestoreSkillVersion, useSkillVersions } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { VersionDiffModal } from "../VersionDiffModal";
import { s } from "./styles";

export function VersionsTab({ skill }: { skill: SkillDetail }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const { data: versions, isLoading, isError, refetch } = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const [diffOf, setDiffOf] = React.useState<number | null>(null);

  const onRestore = (version: number) => {
    if (!window.confirm(t("versions.restoreConfirm", { version }))) return;
    restore.mutate(
      { id: skill.id, version },
      {
        onSuccess: () => toast.success(t("versions.restored", { version })),
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <div style={s.wrap}>
      <div style={s.titleRow}>
        <h3 style={s.title}>{t("versions.title")}</h3>
        {versions && <Badge>{t("versions.count", { count: versions.length })}</Badge>}
      </div>
      <p style={s.subtitle}>{t("versions.subtitle")}</p>

      {isLoading && <Skeleton height={160} />}
      {isError && <ErrorState title={t("versions.loadError")} onRetry={() => refetch()} />}
      {versions && (
        <ol aria-label={t("versions.title")} style={s.list}>
          {versions.map((v) => (
            <VersionRow
              key={v.version}
              v={v}
              restoring={restore.isPending}
              onDiff={() => setDiffOf(v.version)}
              onRestore={() => onRestore(v.version)}
            />
          ))}
        </ol>
      )}

      {diffOf != null && (
        <VersionDiffModal
          skillId={skill.id}
          version={diffOf}
          current={skill.version}
          currentBody={skill.body}
          onClose={() => setDiffOf(null)}
        />
      )}
    </div>
  );
}

function VersionRow({
  v,
  restoring,
  onDiff,
  onRestore,
}: {
  v: SkillVersion;
  restoring: boolean;
  onDiff: () => void;
  onRestore: () => void;
}) {
  const t = useTranslations("skills");
  return (
    <li style={s.row}>
      <span className="mono" style={v.is_current ? { ...s.label, ...s.labelCurrent } : s.label}>
        {`v${v.version}`}
      </span>
      <div style={s.info}>
        <div style={v.note ? s.note : { ...s.note, ...s.noNote }}>{v.note ?? t("versions.noNote")}</div>
        <div className="mono" style={s.date}>
          {formatDay(v.created_at)}
        </div>
      </div>
      {v.is_current ? (
        <Badge color="var(--ok)" dot>
          {t("versions.current")}
        </Badge>
      ) : (
        <div style={s.actions}>
          <Button kind="secondary" size="sm" icon="Eye" onClick={onDiff}>
            {t("versions.diff")}
          </Button>
          <Button kind="secondary" size="sm" icon="History" onClick={onRestore} disabled={restoring}>
            {t("versions.restore")}
          </Button>
        </div>
      )}
    </li>
  );
}
