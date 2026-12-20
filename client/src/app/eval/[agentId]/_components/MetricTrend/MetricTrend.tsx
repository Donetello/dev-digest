/* MetricTrend — recall, precision and citation accuracy of the done full runs of the period (x = run start).
   Three lines told apart by colour, marker shape and legend; a dashed "dataset v{n}" line where the dataset
   version changes (AC-65). Each run has one focusable point; hover or focus shows its details, Escape hides them.
   All text is plain text. recharts draws the lines; the markers are our own so that they can take focus. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import type { EvalRun } from "@devdigest/shared";
import { formatPct, formatRunTime, formatUsd } from "@/components/eval/helpers";
import { datasetBoundaries, doneFullOldestFirst } from "../../helpers";

type Key = "recall" | "precision" | "grounding_pass_rate";
type Shape = "circle" | "square" | "triangle";

const SERIES: readonly { key: Key; label: "recall" | "precision" | "citation"; color: string; shape: Shape }[] = [
  { key: "recall", label: "recall", color: "#4f8cff", shape: "circle" },
  { key: "precision", label: "precision", color: "#f59e0b", shape: "square" },
  { key: "grounding_pass_rate", label: "citation", color: "#34d399", shape: "triangle" },
];

const WIDTH = 760;
const HEIGHT = 260;

interface Active {
  run: EvalRun;
  x: number;
  y: number;
}

export function MetricTrend({ runs }: { runs: readonly EvalRun[] }) {
  const t = useTranslations("eval");
  const points = React.useMemo(() => doneFullOldestFirst(runs), [runs]);
  const [active, setActive] = React.useState<Active | null>(null);
  const byId = React.useMemo(() => new Map(points.map((r) => [r.id, r])), [points]);
  const data = points.map((r) => ({
    id: r.id,
    recall: r.recall,
    precision: r.precision,
    grounding_pass_rate: r.grounding_pass_rate,
  }));
  const boundaries = datasetBoundaries(points);

  if (points.length === 0) {
    return <p style={{ margin: 0, color: "var(--text-secondary)" }}>{t("agentDashboard.trend.empty")}</p>;
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <ul aria-label={t("agentDashboard.trend.label")} style={legend}>
        {SERIES.map((s) => (
          <li key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <svg width={14} height={14} aria-hidden="true">
              <Legend shape={s.shape} color={s.color} />
            </svg>
            {t(`common.metrics.${s.label}`)}
          </li>
        ))}
      </ul>
      <div style={{ position: "relative", overflowX: "auto" }}>
        <LineChart width={WIDTH} height={HEIGHT} data={data} margin={{ top: 22, right: 24, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          <XAxis
            dataKey="id"
            tickFormatter={(id: string) => {
              const run = byId.get(id);
              return run ? formatRunTime(run.started_at).slice(5) : "";
            }}
            tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
            stroke="var(--border-strong)"
          />
          <YAxis
            domain={[0, 1]}
            tickFormatter={(v: number) => formatPct(v)}
            tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
            stroke="var(--border-strong)"
            width={46}
          />
          {boundaries.map((b) => (
            <ReferenceLine
              key={b.index}
              x={points[b.index]!.id}
              stroke="var(--text-secondary)"
              strokeDasharray="5 4"
              label={{
                value: t("agentDashboard.trend.boundary", { dataset: b.dataset_version }),
                position: "top",
                fill: "var(--text-primary)",
                fontSize: 12,
              }}
            />
          ))}
          {SERIES.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={t(`common.metrics.${s.label}`)}
              stroke={s.color}
              strokeWidth={2}
              isAnimationActive={false}
              dot={<TrendMarker series={s} focusable={i === 0} byId={byId} onActive={setActive} />}
              activeDot={false}
            />
          ))}
        </LineChart>
        {active && <Tooltip active={active} />}
      </div>
    </div>
  );
}

/** One data point of a line. recharts clones this element and adds `cx`, `cy` and `payload`. */
function TrendMarker({
  series,
  focusable,
  byId,
  onActive,
  cx,
  cy,
  payload,
}: {
  series: (typeof SERIES)[number];
  focusable: boolean;
  byId: ReadonlyMap<string, EvalRun>;
  onActive: React.Dispatch<React.SetStateAction<Active | null>>;
  cx?: number;
  cy?: number;
  payload?: { id: string };
}) {
  const t = useTranslations("eval");
  const run = payload ? byId.get(payload.id) : undefined;
  if (typeof cx !== "number" || typeof cy !== "number" || !run) return <g />;
  const show = () => onActive({ run, x: cx, y: cy });
  const hide = () => onActive((a) => (a?.run.id === run.id ? null : a));
  const common = { fill: series.color, stroke: "var(--bg-elevated)", strokeWidth: 1 };
  const shape =
    series.shape === "circle" ? (
      <circle cx={cx} cy={cy} r={5} {...common} />
    ) : series.shape === "square" ? (
      <rect x={cx - 4.5} y={cy - 4.5} width={9} height={9} {...common} />
    ) : (
      <polygon points={`${cx},${cy - 6} ${cx + 5.5},${cy + 4.5} ${cx - 5.5},${cy + 4.5}`} {...common} />
    );
  return (
    <g
      data-run={run.id}
      tabIndex={focusable ? 0 : undefined}
      role={focusable ? "img" : undefined}
      aria-label={focusable ? t("agentDashboard.trend.pointLabel", { time: formatRunTime(run.started_at) }) : undefined}
      aria-hidden={focusable ? undefined : true}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={focusable ? show : undefined}
      onBlur={focusable ? hide : undefined}
      onKeyDown={
        focusable
          ? (e) => {
              if (e.key === "Escape") onActive(null);
            }
          : undefined
      }
      style={{ outline: "none", cursor: "pointer" }}
    >
      {/* A larger invisible target, and a ring on focus (the group is the focus target). */}
      <circle cx={cx} cy={cy} r={10} fill="transparent" />
      {shape}
    </g>
  );
}

function Legend({ shape, color }: { shape: Shape; color: string }) {
  if (shape === "circle") return <circle cx={7} cy={7} r={5} fill={color} />;
  if (shape === "square") return <rect x={2} y={2} width={10} height={10} fill={color} />;
  return <polygon points="7,1 13,12 1,12" fill={color} />;
}

function Tooltip({ active }: { active: Active }) {
  const t = useTranslations("eval");
  const { run } = active;
  const rows: [string, string][] = [
    [t("agentDashboard.trend.tooltip.time"), formatRunTime(run.started_at)],
    [t("agentDashboard.trend.tooltip.model"), run.model],
    [t("agentDashboard.trend.tooltip.agent"), `v${run.agent_version}`],
    [t("agentDashboard.trend.tooltip.dataset"), `v${run.dataset_version}`],
    [t("agentDashboard.trend.tooltip.cost"), formatUsd(run.cost_usd)],
    [t("agentDashboard.trend.tooltip.trials"), String(run.trials)],
    [t("agentDashboard.trend.tooltip.recall"), formatPct(run.recall)],
    [t("agentDashboard.trend.tooltip.precision"), formatPct(run.precision)],
    [t("agentDashboard.trend.tooltip.citation"), formatPct(run.grounding_pass_rate)],
  ];
  const flip = active.x > WIDTH - 230;
  return (
    <div
      role="status"
      style={{
        position: "absolute",
        top: Math.max(4, active.y - 8),
        left: flip ? active.x - 224 : active.x + 14,
        width: 210,
        padding: "8px 10px",
        borderRadius: 8,
        border: "1px solid var(--border-strong)",
        background: "var(--bg-elevated)",
        color: "var(--text-primary)",
        fontSize: 12.5,
        pointerEvents: "none",
        boxShadow: "var(--shadow-modal)",
      }}
    >
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <span style={{ color: "var(--text-secondary)" }}>{k}</span>
          <span className="tnum">{v}</span>
        </div>
      ))}
    </div>
  );
}

const legend: React.CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "flex",
  gap: 18,
  fontSize: 13,
  color: "var(--text-primary)",
};
