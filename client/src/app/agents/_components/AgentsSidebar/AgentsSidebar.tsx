/* AgentsSidebar — left column of /agents (design N1): heading, Add Agent menu,
   search and the agent cards. Lives in the route layout, so the search text
   survives moving between agents. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Icon, Skeleton, TextInput } from "@devdigest/ui";
import { useAgents, useUpdateAgent } from "@/lib/hooks/agents";
import { parsePeriod, periodParams } from "@/lib/period";
import { filterAgents, resolveAgentTab } from "../../helpers";
import { AddAgentMenu } from "../AddAgentMenu";
import { AgentCard } from "../AgentCard";
import { s } from "./styles";

export function AgentsSidebar() {
  const t = useTranslations("agents");
  const router = useRouter();
  const search = useSearchParams();
  const tab = resolveAgentTab(search.get("tab"));
  // Comparing the Stats of two agents only makes sense over the same period.
  const period = tab === "stats" ? `&${periodParams(parsePeriod(search))}` : "";
  const { id: selectedId } = useParams<{ id?: string }>();
  const agents = useAgents();
  const update = useUpdateAgent();
  const [query, setQuery] = React.useState("");

  const visible = filterAgents(agents.data ?? [], query);

  return (
    <aside style={s.aside}>
      <div style={s.head}>
        <div style={s.titleRow}>
          <h1 style={s.title}>{t("list.title")}</h1>
          <AddAgentMenu />
        </div>
        <label>
          <span style={s.visuallyHidden}>{t("list.searchLabel")}</span>
          <TextInput
            value={query}
            onChange={setQuery}
            placeholder={t("list.searchPlaceholder")}
            suffix={<Icon.Search size={14} />}
          />
        </label>
      </div>
      <div style={s.scroll}>
        {agents.isLoading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} height={96} style={s.skeleton} />)
        ) : agents.isError ? (
          <ErrorState title={t("list.loadError")} onRetry={() => agents.refetch()} />
        ) : visible.length === 0 ? (
          // Only reached with agents present (the layout hides the sidebar when there are none).
          <p style={s.noMatch}>{t("list.noMatch", { query })}</p>
        ) : (
          <ul aria-label={t("list.title")} style={s.list}>
            {visible.map((a) => (
              <li key={a.id}>
                <AgentCard
                  ag={a}
                  active={a.id === selectedId}
                  skillCount={a.skill_count}
                  onClick={() => {
                    if (a.id !== selectedId) router.push(`/agents/${a.id}?tab=${tab}${period}`);
                  }}
                  onToggle={(enabled) => update.mutate({ id: a.id, patch: { enabled } })}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
