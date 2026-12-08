/* AddSkillButton — split button: the main part creates a skill, the chevron
   opens the menu (create, import from a .md/.zip file, search community skills).
   It owns the import flow: file -> server preview -> review modal, or
   community panel -> review modal. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown } from "@devdigest/ui";
import type { CommunitySkill, SkillImportPreview } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { fileToBase64 } from "@/lib/file-to-base64";
import { usePreviewSkillImport } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { checkImportFile } from "../../helpers";
import { CommunityPanel } from "../CommunityPanel";
import { ImportSkillModal } from "../ImportSkillModal";

interface ActiveImport {
  /** Changes per import so the modal's form state starts fresh. */
  id: number;
  preview: SkillImportPreview;
  source: "imported_file" | "community";
}

/** The 422 `details.reason` code, if the error carries one. */
function reasonOf(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null;
  const reason = (err.details as { reason?: unknown } | undefined)?.reason;
  return typeof reason === "string" ? reason : null;
}

/** `canLeave` asks about unsaved edits; false keeps the user where they are. */
export function AddSkillButton({ canLeave = () => true }: { canLeave?: () => boolean }) {
  const t = useTranslations("skills");
  const router = useRouter();
  const toast = useToast();
  const previewImport = usePreviewSkillImport();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const counter = React.useRef(0);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [active, setActive] = React.useState<ActiveImport | null>(null);

  const openModal = (preview: SkillImportPreview, source: ActiveImport["source"]) => {
    counter.current += 1;
    setActive({ id: counter.current, preview, source });
  };

  const create = () => {
    if (canLeave()) router.push("/skills/new");
  };
  const pickFile = () => {
    if (canLeave()) fileInput.current?.click();
  };
  const openCommunity = () => {
    if (canLeave()) setPanelOpen(true);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ""; // picking the same file again must fire `change` again
    if (!file) return;
    const problem = checkImportFile(file);
    if (problem) {
      toast.error(t(`importErrors.${problem}`));
      return;
    }
    let content_base64: string;
    try {
      content_base64 = await fileToBase64(file);
    } catch {
      toast.error(t("importErrors.generic"));
      return;
    }
    previewImport.mutate(
      { file_name: file.name, content_base64 },
      {
        onSuccess: (preview) => openModal(preview, "imported_file"),
        onError: (err) => {
          const reason = reasonOf(err);
          toast.error(reason ? t(`importErrors.${reason}`) : t("importErrors.generic"));
        },
      },
    );
  };

  const importCommunity = (skill: CommunitySkill) => {
    setPanelOpen(false);
    openModal(
      { name: skill.name, description: skill.desc, type: skill.type, body: skill.body, warnings: [], ignored_files: [] },
      "community",
    );
  };

  return (
    <div style={{ display: "inline-flex", gap: 1 }}>
      <Button kind="primary" size="sm" icon="Plus" onClick={create}>
        {t("page.addSkill")}
      </Button>
      <Dropdown
        align="right"
        width={240}
        trigger={<Button kind="primary" size="sm" icon="ChevronDown" aria-label={t("page.menu.create")} />}
        items={[
          { label: t("page.menu.create"), icon: "Edit", onClick: create },
          { label: t("page.menu.fromFile"), icon: "Upload", onClick: pickFile },
          { label: t("page.menu.community"), icon: "Globe", onClick: openCommunity },
        ]}
      />
      <input
        ref={fileInput}
        type="file"
        accept=".md,.zip"
        hidden
        aria-label={t("page.menu.fromFile")}
        onChange={(e) => void onFile(e)}
      />
      {panelOpen && <CommunityPanel onClose={() => setPanelOpen(false)} onImport={importCommunity} />}
      {active && (
        <ImportSkillModal key={active.id} preview={active.preview} source={active.source} onClose={() => setActive(null)} />
      )}
    </div>
  );
}
