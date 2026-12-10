"use client";

import React from "react";

/**
 * Height of an element in px, kept current through a ResizeObserver (0 until measured).
 * Takes the element itself (held in state through a callback ref), because the PR header
 * mounts only after the page has loaded: a ref object would be empty when the effect first runs.
 */
export function useElementHeight(element: HTMLElement | null): number {
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => {
    if (!element) return;
    const measure = () => setHeight(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return height;
}
