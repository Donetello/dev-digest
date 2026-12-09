/* Which FindingsPanel owns the keyboard shortcuts.

   A PR page mounts one panel per open review run, and the j/k/a/d shortcuts are
   page-wide (window keydown). Exactly one panel may react to a key press: the
   one the user last interacted with — otherwise the first one still mounted.
   Collapsing a run unmounts its panel, so ownership passes on automatically. */
import React from "react";

/** Mounted panels, in mount order. */
let panels: string[] = [];
let activeId: string | null = null;
const listeners = new Set<() => void>();

function setActive(id: string | null) {
  if (activeId === id) return;
  activeId = id;
  listeners.forEach((notify) => notify());
}

function register(id: string): () => void {
  panels = [...panels, id];
  if (activeId === null) setActive(id);
  return () => {
    panels = panels.filter((p) => p !== id);
    if (activeId === id) setActive(panels[0] ?? null);
  };
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/**
 * Register the calling panel for the page-wide shortcuts.
 * `isActive` — whether this panel currently owns them (also drives the focus
 * highlight, so only one panel ever shows a focused finding);
 * `activate` — call when the user interacts with the panel (pointer / focus).
 */
export function useActivePanel(): { isActive: boolean; activate: () => void } {
  const id = React.useId();
  React.useEffect(() => register(id), [id]);
  const isActive = React.useSyncExternalStore(
    subscribe,
    () => activeId === id,
    () => false,
  );
  const activate = React.useCallback(() => setActive(id), [id]);
  return { isActive, activate };
}
