/* VersionDiffModal — line diff of an older version against the current body.
   Added lines are <ins>, removed ones <del>, so the change is not told by
   colour alone. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ErrorState, Modal, Skeleton } from "@devdigest/ui";
import { useSkillVersion } from "@/lib/hooks/skills";
import { lineDiff, type DiffLine } from "@/lib/line-diff";

const pre: React.CSSProperties = { margin: 0, fontSize: 12.5, lineHeight: "20px", maxHeight: "60vh", overflow: "auto" };
const LINE: Record<DiffLine["kind"], { tag: "span" | "ins" | "del"; prefix: string; style: React.CSSProperties }> = {
  same: { tag: "span", prefix: "  ", style: { color: "var(--text-secondary)" } },
  add: { tag: "ins", prefix: "+ ", style: { color: "var(--ok)", background: "rgba(16,185,129,.12)" } },
  del: { tag: "del", prefix: "- ", style: { color: "var(--crit)", background: "rgba(239,68,68,.12)" } },
};
const lineBase: React.CSSProperties = { display: "block", padding: "0 8px", textDecoration: "none" };

export function VersionDiffModal({
  skillId,
  version,
  current,
  currentBody,
  onClose,
}: {
  skillId: string;
  version: number;
  current: number;
  currentBody: string;
  onClose: () => void;
}) {
  const t = useTranslations("skills");
  return (
    <Modal width={820} title={t("versions.diffTitle", { version, current })} onClose={onClose}>
      <DiffBody skillId={skillId} version={version} currentBody={currentBody} />
    </Modal>
  );
}

function DiffBody({ skillId, version, currentBody }: { skillId: string; version: number; currentBody: string }) {
  const t = useTranslations("skills");
  const { data, isError, refetch } = useSkillVersion(skillId, version);
  if (isError) return <ErrorState title={t("versions.diffLoadError")} onRetry={() => refetch()} />;
  if (!data) return <Skeleton height={200} />;
  return (
    <pre className="mono" style={pre}>
      {lineDiff(data.body, currentBody).map((l, i) => {
        const { tag: Tag, prefix, style } = LINE[l.kind];
        return (
          <Tag key={i} style={{ ...lineBase, ...style }}>
            {`${prefix}${l.text}`}
          </Tag>
        );
      })}
    </pre>
  );
}
