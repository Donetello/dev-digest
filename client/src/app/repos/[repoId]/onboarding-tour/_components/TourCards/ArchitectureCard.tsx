/* ArchitectureCard — overview text, stack, and the diagram with its text form for a screen reader. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { MermaidDiagram } from "@/components/mermaid-diagram/MermaidDiagram";
import { useTheme } from "@/lib/theme";
import { diagramLines, diagramSource } from "../../tour-diagram";
import type { CardProps } from "./FileLink";
import { OverviewText } from "./OverviewText";
import { s } from "./styles";

export function ArchitectureCard({ tour, repoFullName }: CardProps) {
  const t = useTranslations("onboardingTour");
  const { theme } = useTheme();
  const { overview, stack, nodes, edges, linked_paths } = tour.architecture;
  const source = diagramSource(nodes, edges);
  const lines = diagramLines(nodes, edges);

  return (
    <>
      {overview && (
        <OverviewText overview={overview} linkedPaths={linked_paths} repoFullName={repoFullName} commit={tour.commit} />
      )}
      {stack.length > 0 && (
        <p style={s.stack}>
          {t("architecture.stack")} {stack.join(", ")}
        </p>
      )}
      {source && (
        <>
          <div aria-hidden="true" style={s.diagram}>
            <MermaidDiagram chart={source} theme={theme === "light" ? "default" : "dark"} />
          </div>
          <ul aria-label={t("architecture.diagram")} style={{ ...s.srOnly, listStyle: "none" }}>
            {lines.arrows.map((a, i) => (
              <li key={`a${i}`}>{t(a.kind === "imports" ? "architecture.imports" : "architecture.dependsOn", { from: a.from, to: a.to })}</li>
            ))}
            {lines.alone.map((label, i) => (
              <li key={`b${i}`}>{t("architecture.alone", { label })}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
