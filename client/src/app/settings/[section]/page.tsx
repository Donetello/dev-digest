import { notFound } from "next/navigation";
// The nav module directly, not the "@devdigest/ui" barrel: this is a server component, and the
// barrel pulls client-only code (recharts) into the server render, which crashes it.
import { SETTINGS_SECTIONS } from "@devdigest/ui/nav";
import { SettingsView } from "./_components/SettingsView";

/* Route: /settings/:section. Thin route entry — the view, its section panels,
   styles, constants and i18n are colocated under _components/SettingsView.
   An unknown section is a 404 rather than a silent fallback to the first one. */
export default async function SettingsPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SETTINGS_SECTIONS.some((sec) => sec.key === section)) notFound();
  return <SettingsView />;
}
