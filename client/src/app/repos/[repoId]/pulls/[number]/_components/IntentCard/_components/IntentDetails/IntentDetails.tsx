/* IntentDetails — the Intent card body, as in the design: the derived intent and its scope. How it was
   derived (sources, model, recompute) sits behind one collapsed row, so the card stays compact.
   Pure view: the container owns the data and the recompute request. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, SectionLabel } from "@devdigest/ui";
import type { PrIntentRecord } from "@devdigest/shared";
import { formatWhen } from "@/lib/format-date";
import { CONFIDENCE_COLORS, SOURCE_STATUS_COLORS, modelLabel } from "./helpers";
import { s } from "./styles";

interface IntentDetailsProps {
  record: PrIntentRecord;
  onRecompute: () => void;
  pending: boolean;
}

export function IntentDetails({ record, onRecompute, pending }: IntentDetailsProps) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();
  const conf = CONFIDENCE_COLORS[record.confidence];
  const model = modelLabel(record);
  const when = formatWhen(record.updated_at);
  const read = record.sources.filter((src) => src.status === "read").length;
  const notFound = record.sources.filter((src) => src.status === "not_found").length;

  return (
    <>
      <SectionLabel
        icon="Target"
        right={
          <span style={s.headRight}>
            {record.stale && (
              <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
                {t("intent.outdated")}
              </Badge>
            )}
            <Badge color={conf.color} bg={conf.bg}>
              {t(`intent.confidence.${record.confidence}`)}
            </Badge>
          </span>
        }
      >
        {t("intent.title")}
      </SectionLabel>

      <p style={s.quote}>{`“${record.intent}”`}</p>

      <div style={s.columns}>
        <div>
          <div style={s.inHeader}>
            <Icon.Check size={13} />
            {t("intent.inScope")}
          </div>
          <ScopeList items={record.in_scope} itemStyle={s.inItem} bulletStyle={s.inBullet} empty={t("intent.noneListed")} />
        </div>
        <div>
          <div style={s.outHeader}>
            <Icon.X size={13} />
            {t("intent.outOfScope")}
          </div>
          <ScopeList items={record.out_of_scope} itemStyle={s.outItem} bulletStyle={s.outBullet} empty={t("intent.noneListed")} />
        </div>
      </div>

      <div style={s.divider} />

      <div style={s.derivation}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          style={open ? s.toggleOpen : s.toggle}
        >
          <Icon.FileText size={14} style={s.toggleIcon} />
          <span style={s.toggleLabel}>{t("intent.sources")}</span>
          <Badge color="var(--text-secondary)">{read}</Badge>
          {notFound > 0 && (
            <Badge color="var(--warn)" bg="var(--warn-bg)">
              {t("intent.notFoundCount", { count: notFound })}
            </Badge>
          )}
          <Icon.ChevronDown size={15} style={open ? s.chevronOpen : s.chevron} />
        </button>

        {open && (
          <div id={panelId} style={s.panel}>
            {record.sources.map((src, i) => (
              <div key={`${src.kind}:${src.ref}:${i}`} style={s.sourceRow}>
                <span style={s.sourceKind}>{t(`intent.sourceKind.${src.kind}`)}</span>
                <span className="mono">{src.ref}</span>
                <span style={{ ...s.sourceStatus, color: SOURCE_STATUS_COLORS[src.status] }}>
                  {t(`intent.sourceStatus.${src.status}`)}
                </span>
              </div>
            ))}
            <div style={s.footer}>
              <span>{model ? t("intent.derivedBy", { model, when }) : when}</span>
              <Button size="sm" kind="ghost" icon="RefreshCw" onClick={onRecompute} disabled={pending}>
                {pending ? t("intent.deriving") : t("intent.recompute")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function ScopeList({
  items,
  itemStyle,
  bulletStyle,
  empty,
}: {
  items: string[];
  itemStyle: React.CSSProperties;
  bulletStyle: React.CSSProperties;
  empty: string;
}) {
  if (items.length === 0) return <div style={itemStyle}>{empty}</div>;
  return (
    <ul style={s.list}>
      {items.map((item, i) => (
        <li key={i} style={itemStyle}>
          <span aria-hidden style={bulletStyle}>
            ·
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
