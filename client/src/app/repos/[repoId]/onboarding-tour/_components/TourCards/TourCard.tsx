/* TourCard — one card: icon, title, arrow. The header is a button that tells a screen reader whether the card is open. */
"use client";

import React from "react";
import { Icon, type IconName } from "@devdigest/ui";
import type { CardId } from "./constants";
import { s } from "./styles";

interface TourCardProps {
  id: CardId;
  icon: IconName;
  title: string;
  open: boolean;
  onToggle: (id: CardId) => void;
  children: React.ReactNode;
}

export function TourCard({ id, icon, title, open, onToggle, children }: TourCardProps) {
  const CardIcon = Icon[icon];
  return (
    <section id={id} aria-labelledby={`${id}-title`} style={s.card}>
      <h2 style={s.heading}>
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => onToggle(id)} style={s.header}>
          <span aria-hidden="true" style={{ display: "inline-flex", color: "var(--accent-text)" }}>
            <CardIcon size={18} />
          </span>
          <span id={`${id}-title`} style={s.title}>
            {title}
          </span>
          <span
            aria-hidden="true"
            style={{ display: "inline-flex", transform: open ? "none" : "rotate(-90deg)", transition: "transform .12s" }}
          >
            <Icon.ChevronDown size={16} />
          </span>
        </button>
      </h2>
      <div id={`${id}-body`} hidden={!open} style={s.body}>
        {children}
      </div>
    </section>
  );
}
