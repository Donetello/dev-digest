/* TourContents — "ON THIS PAGE": the five names as links. The part being read is marked by a bar, bold text and
   aria-current. jsdom has no IntersectionObserver: it is used only when the browser has it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CARD_IDS, CARD_TITLE_KEY, type CardId } from "../TourCards";
import { s } from "./styles";

const FALLBACK_MARGIN = 72;
/** A little above the place where a card stops after a press, so that the card before it (its bottom is higher) is out. */
const BAND_SLACK = 8;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

/** The element that scrolls the cards; null when it is the window. */
function scrollerOf(card: HTMLElement | null): HTMLElement | null {
  let el = card?.parentElement ?? null;
  while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
  return el;
}

/** The top of the area that is read: the top of the scroll area plus the scroll margin of a card. */
function bandTop(first: HTMLElement | null, scroller: HTMLElement | null): number {
  const margin = (first && parseFloat(getComputedStyle(first).scrollMarginTop)) || FALLBACK_MARGIN;
  const top = scroller ? Math.max(0, scroller.getBoundingClientRect().top) : 0;
  return Math.max(0, Math.round(top + margin - BAND_SLACK));
}

/**
 * The first card (in page order) in the band under the top of the page; the one before stays when none is.
 * A press holds its name until the user scrolls by hand: the smooth scroll of the press reports other cards on the way.
 */
function useReadingCard(enabled: boolean): [CardId, (id: CardId) => void] {
  const [active, setActive] = React.useState<CardId>(CARD_IDS[0]);
  const held = React.useRef(false);
  const visible = React.useRef(new Set<CardId>());
  React.useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const seen = visible.current;
    const first = document.getElementById(CARD_IDS[0]);
    const scroller = scrollerOf(first);
    const pick = () => {
      const reading = CARD_IDS.find((id) => seen.has(id));
      if (reading) setActive(reading);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = e.target.id as CardId;
          if (e.isIntersecting) seen.add(id);
          else seen.delete(id);
        }
        if (!held.current) pick();
      },
      { rootMargin: `-${bandTop(first, scroller)}px 0px -60% 0px` },
    );
    for (const id of CARD_IDS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    const release = () => {
      if (!held.current) return;
      held.current = false;
      pick();
    };
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key)) release();
    };
    // A press on the scroll bar is a press on the scrolling element itself, not on something inside it.
    const onPointer = (e: PointerEvent) => {
      if (e.target === scroller) release();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      observer.disconnect();
      seen.clear();
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled]);
  const press = React.useCallback((id: CardId) => {
    held.current = true;
    setActive(id);
  }, []);
  return [active, press];
}

interface TourContentsProps {
  /** A press: the page opens the card, scrolls to it and writes the address. */
  onSelect: (id: CardId) => void;
  /** The cards are on the screen (they are what the observer watches). */
  enabled: boolean;
}

export function TourContents({ onSelect, enabled }: TourContentsProps) {
  const t = useTranslations("onboardingTour");
  const [active, press] = useReadingCard(enabled);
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
                press(id);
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
