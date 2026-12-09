import type { DropdownItemDef } from "@devdigest/ui";
import { AGENT_TEMPLATES } from "../../constants";

/** One menu item per template; picking one opens the create modal named after it. */
export function templateItems(open: (name: string) => void): DropdownItemDef[] {
  return AGENT_TEMPLATES.map((name) => ({ label: name, icon: "Cpu", muted: true, onClick: () => open(name) }));
}
