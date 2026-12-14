/* TourContents — "ON THIS PAGE": the five names as links. The part being read is marked by a bar, bold text and
   aria-current. jsdom has no IntersectionObserver: it is used only when the browser has it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CARD_IDS, CARD_TITLE_KEY, type CardId } from "../TourCards";
import { s } from "./styles";

/** The first card (in page order) of those on the screen; the one before stays when none is. */
function useReadingCard(enabled: boolean): [CardId, (id: CardId) => void] {
  const [active, setActive] = React.useState<CardId>(CARD_IDS[0]);
  React.useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<CardId>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = e.target.id as CardId;
          if (e.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        const first = CARD_IDS.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    for (const id of CARD_IDS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [enabled]);
  return [active, setActive];
}

interface TourContentsProps {
  /** A press: the page opens the card, scrolls to it and writes the address. */
  onSelect: (id: CardId) => void;
  /** The cards are on the screen (they are what the observer watches). */
  enabled: boolean;
}

export function TourContents({ onSelect, enabled }: TourContentsProps) {
  const t = useTranslations("onboardingTour");
  const [active, setActive] = useReadingCard(enabled);
  return (
    <nav aria-labelledby="tour-contents-title" className="tour-contents" style={s.nav}>
      <h2 id="tour-contents-title" style={s.title}>
        {t("contents.title")}
      </h2>
      <ul style={s.list}>
        {CARD_IDS.map((id) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={active === id ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                setActive(id);
                onSelect(id);
              }}
              style={{ ...s.link, ...(active === id ? s.current : null) }}
            >
              {t(CARD_TITLE_KEY[id])}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
