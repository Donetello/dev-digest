/* PeriodPicker — 1 day, 30 days or chosen days, for the Stats tab and Agent Performance. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import { dayOf, isValidRange, periodDays, type Period } from "@/lib/period";
import { s } from "./styles";

const shortDay = (d: Date) => d.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });

export function PeriodPicker({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  const t = useTranslations("agentPerformance.period");
  // The date fields show before a custom period is applied, so nothing loads for a half-typed one.
  const [editing, setEditing] = React.useState(false);
  const days = periodDays(period, new Date());
  const custom = editing || period.kind === "custom";
  const pick = (kind: "1d" | "30d") => {
    setEditing(false);
    onChange({ kind });
  };

  return (
    <div style={s.picker}>
      <div style={s.pickerRow}>
        <span style={s.range}>
          <Icon.Calendar size={13} />
          {t("range", { from: shortDay(days.from), to: period.kind === "custom" ? shortDay(days.to) : t("now") })}
        </span>
        <div role="group" aria-label={t("label")} style={s.segments}>
          {(["1d", "30d"] as const).map((kind) => (
            <Segment key={kind} on={!custom && period.kind === kind} onClick={() => pick(kind)}>
              {t(kind)}
            </Segment>
          ))}
          <Segment on={custom} onClick={() => setEditing(true)}>
            {t("custom")}
          </Segment>
        </div>
      </div>
      {custom && (
        <CustomDays
          key={`${dayOf(days.from)}/${dayOf(days.to)}`}
          from={dayOf(days.from)}
          to={dayOf(days.to)}
          onApply={(from, to) => {
            setEditing(false);
            onChange({ kind: "custom", from, to });
          }}
        />
      )}
    </div>
  );
}

function Segment({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} style={{ ...s.segment, ...(on ? s.segmentOn : {}) }}>
      {children}
    </button>
  );
}

function CustomDays(props: { from: string; to: string; onApply: (from: string, to: string) => void }) {
  const t = useTranslations("agentPerformance.period");
  const [from, setFrom] = React.useState(props.from);
  const [to, setTo] = React.useState(props.to);
  const valid = isValidRange(from, to);
  return (
    <form
      style={s.pickerRow}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) props.onApply(from, to);
      }}
    >
      {!valid && (
        <span role="alert" style={s.invalid}>
          {t("invalid")}
        </span>
      )}
      <label style={s.dayLabel}>
        {t("from")}
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={s.day} />
      </label>
      <label style={s.dayLabel}>
        {t("to")}
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={s.day} />
      </label>
      <Button type="submit" kind="secondary" size="sm" disabled={!valid}>
        {t("apply")}
      </Button>
    </form>
  );
}
