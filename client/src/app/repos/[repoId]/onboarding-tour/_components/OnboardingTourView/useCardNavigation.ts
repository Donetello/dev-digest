/* useCardNavigation — which cards are open, and how a press in the contents (or an address with `#first-tasks`)
   opens a card, scrolls to it and writes the address. jsdom has no `scrollIntoView`: it is called only when it exists. */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ALL_OPEN, CARD_IDS, type CardId } from "../TourCards";

function isCardId(value: string): value is CardId {
  return (CARD_IDS as readonly string[]).includes(value);
}

export function useCardNavigation(tourShown: boolean) {
  const [open, setOpen] = useState<Record<CardId, boolean>>(ALL_OPEN);

  const toggle = useCallback((id: CardId) => setOpen((o) => ({ ...o, [id]: !o[id] })), []);

  const select = useCallback((id: CardId) => {
    setOpen((o) => ({ ...o, [id]: true }));
    const el = document.getElementById(id);
    if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "start" });
    window.history.replaceState(null, "", `#${id}`);
  }, []);

  // An address that ends with a card opens at that card, once, when the cards are first there.
  const arrived = useRef(false);
  useEffect(() => {
    if (!tourShown || arrived.current) return;
    arrived.current = true;
    const id = window.location.hash.slice(1);
    if (isCardId(id)) select(id);
  }, [tourShown, select]);

  return { open, toggle, select };
}
