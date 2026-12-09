/** Whether an event target is a text-entry element (guards typing-aware keyboard
    shortcuts: the app shell's global ones and the findings panel's j/k/a/d). */
export function isTextInput(el: EventTarget | null): boolean {
  const node = el as HTMLElement | null;
  if (!node) return false;
  const tag = node.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!node.isContentEditable;
}
