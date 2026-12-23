/* AgentPicker — the "Run Review" button of the PR header: check agents, see the estimate,
   start one multi-agent run (ui.md, section 1). */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Icon, Skeleton } from "@devdigest/ui";
import { MULTI_AGENT_MAX } from "@devdigest/shared";
import { useStartMultiAgentRun } from "@/lib/hooks/multi-agent";
import { formatWholeSeconds } from "@/lib/format-run";
import { Popover } from "../../../../_components/Popover";
import { SelectionTotals, StartError, useAgentSelection } from "../../../../_components/AgentSelection";
import { s } from "./styles";

const MENU_WIDTH = 340;

interface AgentPickerProps {
  repoId: string;
  prId: string;
  /** Some file of the loaded PR has text changes. */
  hasDiff: boolean;
  /** Merged or closed: still allowed, the review is informational. */
  merged: boolean;
}

export function AgentPicker(props: AgentPickerProps) {
  const t = useTranslations("multiAgent");
  const tr = useTranslations("prReview");
  return (
    <Popover
      label={t("picker.menuLabel")}
      align="right"
      width={MENU_WIDTH}
      trigger={(p) => (
        <span
          title={props.merged ? tr("runReview.mergedTooltip") : undefined}
          style={props.merged ? { opacity: 0.6 } : undefined}
        >
          <Button {...p} kind="secondary" size="sm" icon="Sparkles" iconRight="ChevronDown">
            {tr("runReview.runReview")}
          </Button>
        </span>
      )}
    >
      {/* Mounted only while open, so the selection starts over at every opening. */}
      {() => <PickerMenu {...props} />}
    </Popover>
  );
}

function PickerMenu({ repoId, prId, hasDiff, merged }: AgentPickerProps) {
  const t = useTranslations("multiAgent");
  const router = useRouter();
  const selection = useAgentSelection();
  const start = useStartMultiAgentRun();
  const sending = React.useRef(false);
  const uid = React.useId();

  const { agents, estimates, checked, blocked } = selection;
  const list = agents.data;
  const noAgents = list?.length === 0;
  const starting = start.isPending || start.isSuccess;
  const inactive = !list || blocked !== null || !hasDiff || starting;
  const byAgent = new Map((estimates.data ?? []).map((e) => [e.agent_id, e]));

  const run = async () => {
    // The ref catches a second press that arrives before the pending state is rendered.
    if (inactive || sending.current) return;
    sending.current = true;
    try {
      const res = await start.mutateAsync({ prId, agentIds: checked });
      router.push(`/repos/${repoId}/multi-agent/${res.id}`);
    } catch {
      sending.current = false; // shown by <StartError>
    }
  };

  return (
    <div style={s.menu}>
      {merged && <div style={s.note}>{t("picker.merged")}</div>}
      <div style={s.header}>
        <span>{t("picker.title")}</span>
        <button type="button" style={s.textButton} disabled={starting} onClick={selection.clear}>
          {t("picker.clear")}
        </button>
      </div>

      {agents.isLoading && (
        <div style={s.state}>
          <span role="status">{t("picker.loading")}</span>
          <Skeleton height={18} />
          <Skeleton height={18} />
          <Skeleton height={18} />
        </div>
      )}
      {!list && agents.isError && (
        <div style={s.state}>
          <span role="alert">{t("picker.loadError")}</span>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => agents.refetch()}>
            {t("picker.retry")}
          </Button>
        </div>
      )}
      {noAgents && (
        <Link href="/agents" style={{ ...s.state, textDecoration: "underline" }}>
          {t("picker.noAgents")}
        </Link>
      )}

      {list && list.length > 0 && (
        <div style={s.list}>
          {list.map((a) => {
            const nameId = `${uid}-name-${a.id}`;
            const metaId = `${uid}-meta-${a.id}`;
            return (
              <label key={a.id} style={s.row}>
                <input
                  type="checkbox"
                  checked={checked.includes(a.id)}
                  disabled={starting}
                  onChange={() => selection.toggle(a.id)}
                  aria-labelledby={nameId}
                  aria-describedby={metaId}
                />
                <Icon.Cpu size={14} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                <span id={nameId} style={s.name} title={a.name}>
                  {a.name}
                </span>
                <span id={metaId} style={s.meta}>
                  {!a.enabled && <span style={{ marginRight: 8 }}>{t("picker.disabled")}</span>}
                  <span className="mono tnum">
                    {byAgent.get(a.id)?.duration_ms != null
                      ? `~${formatWholeSeconds(byAgent.get(a.id)!.duration_ms)}`
                      : "—"}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}

      <div style={s.footer}>
        {!noAgents && (
          <>
            <StartError repoId={repoId} error={start.error} />
            {!hasDiff && (
              <div style={{ fontSize: 12.5 }}>
                <div style={{ fontWeight: 600 }}>{t("noDiff.title")}</div>
                <div style={s.meta}>{t("noDiff.body")}</div>
              </div>
            )}
            {list && blocked && (
              <div role="status" style={s.meta}>
                {blocked === "none" ? t("selection.chooseOne") : t("selection.chooseMax", { max: MULTI_AGENT_MAX })}
              </div>
            )}
            {/* aria-disabled, not disabled: the button keeps the focus while the start is sent. */}
            <Button
              kind="primary"
              size="sm"
              full
              icon={starting ? undefined : "Play"}
              aria-disabled={inactive}
              aria-busy={starting}
              onClick={run}
              style={inactive ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
            >
              {starting && <Icon.RefreshCw size={14} style={{ animation: "ddspin 1s linear infinite" }} />}
              {t("picker.run", { count: checked.length })}
            </Button>
            <SelectionTotals checkedIds={checked} estimates={estimates.data} />
          </>
        )}
        <Link href="/agents" style={s.configure}>
          <Icon.Settings size={14} style={{ color: "var(--text-secondary)" }} />
          {t("picker.configure")}
        </Link>
      </div>
    </div>
  );
}
