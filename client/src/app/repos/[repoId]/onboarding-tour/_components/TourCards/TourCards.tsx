/* TourCards — the five cards of a tour in order. Which are open is the page's business (`open`, `onToggle`),
   so that the contents and the address can open one. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { OnboardingTour } from "@devdigest/shared";
import { ArchitectureCard } from "./ArchitectureCard";
import { CARD_ICON, CARD_IDS, CARD_TITLE_KEY, type CardId } from "./constants";
import { CriticalPathsCard, ReadingPathCard } from "./PathCards";
import { RunCard } from "./RunCard";
import { s } from "./styles";
import { TasksCard } from "./TasksCard";
import { TourCard } from "./TourCard";

interface TourCardsProps {
  tour: OnboardingTour;
  repoFullName: string;
  open: Record<CardId, boolean>;
  onToggle: (id: CardId) => void;
}

export function TourCards({ tour, repoFullName, open, onToggle }: TourCardsProps) {
  const t = useTranslations("onboardingTour");
  const body = { tour, repoFullName };
  return (
    <div style={s.list}>
      {CARD_IDS.map((id) => (
        <TourCard
          key={id}
          id={id}
          icon={CARD_ICON[id]}
          title={t(CARD_TITLE_KEY[id])}
          open={open[id]}
          onToggle={onToggle}
        >
          {id === "architecture-overview" && <ArchitectureCard {...body} />}
          {id === "critical-paths" && <CriticalPathsCard {...body} />}
          {id === "how-to-run-locally" && <RunCard {...body} />}
          {id === "guided-reading-path" && <ReadingPathCard {...body} />}
          {id === "first-tasks" && <TasksCard {...body} />}
        </TourCard>
      ))}
    </div>
  );
}
