import type { IconName } from "@devdigest/ui";

/** The five cards in order. The id is the DOM id and the ending of the address (`#first-tasks`). */
export const CARD_IDS = [
  "architecture-overview",
  "critical-paths",
  "how-to-run-locally",
  "guided-reading-path",
  "first-tasks",
] as const;

export type CardId = (typeof CARD_IDS)[number];

/** The key of the title of each card in the `onboardingTour` messages. */
export const CARD_TITLE_KEY: Record<CardId, string> = {
  "architecture-overview": "cards.architecture",
  "critical-paths": "cards.criticalPaths",
  "how-to-run-locally": "cards.run",
  "guided-reading-path": "cards.reading",
  "first-tasks": "cards.tasks",
};

export const CARD_ICON: Record<CardId, IconName> = {
  "architecture-overview": "Boxes",
  "critical-paths": "Activity",
  "how-to-run-locally": "Command",
  "guided-reading-path": "ListChecks",
  "first-tasks": "Target",
};

/** How long a copy button shows its result: a command (check mark), the header buttons (message). */
export const COMMAND_COPY_MS = 2000;
export const HEADER_COPY_MS = 4000;

/** Whether the viewer can see the card open: all are open at first. */
export const ALL_OPEN: Record<CardId, boolean> = {
  "architecture-overview": true,
  "critical-paths": true,
  "how-to-run-locally": true,
  "guided-reading-path": true,
  "first-tasks": true,
};
