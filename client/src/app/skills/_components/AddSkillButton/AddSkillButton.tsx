/* AddSkillButton — one "Add Skill ▾" menu: import from a .md/.zip file or a URL,
   search community skills, and create from scratch.
   It owns the import flow: file -> server preview -> review modal, URL modal ->
   server preview -> review modal, or community panel -> review modal. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown } from "@devdigest/ui";
import type { CommunitySkill, SkillImportPreview } from "@devdigest/shared";
import { fileToBase64 } from "@/lib/file-to-base64";
import { usePreviewSkillImport } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { checkImportFile, importReasonOf } from "../../helpers";
import { CommunityPanel } from "../CommunityPanel";
import { ImportSkillModal } from "../ImportSkillModal";
import { ImportUrlModal } from "../ImportUrlModal";

interface ActiveImport {
  /** Changes per import so the modal's form state starts fresh. */
  id: number;
  preview: SkillImportPreview;
  source: "imported_file" | "imported_url" | "community";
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
  const [urlOpen, setUrlOpen] = React.useState(false);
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
  const openUrl = () => {
    if (canLeave()) setUrlOpen(true);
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
          const reason = importReasonOf(err);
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
    <div style={{ display: "inline-flex" }}>
      <Dropdown
        align="right"
        width={240}
        trigger={
          <Button kind="primary" size="sm" icon="Plus" iconRight="ChevronDown">
            {t("page.addSkill")}
          </Button>
        }
        items={[
          { label: t("page.menu.fromFile"), icon: "Upload", onClick: pickFile },
          { label: t("page.menu.fromUrl"), icon: "Link", onClick: openUrl },
          { label: t("page.menu.community"), icon: "Globe", onClick: openCommunity },
          { divider: true },
          { label: t("page.menu.create"), icon: "Edit", onClick: create },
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
      {urlOpen && (
        <ImportUrlModal
          onClose={() => setUrlOpen(false)}
          onPreview={(preview) => {
            setUrlOpen(false);
            openModal(preview, "imported_url");
          }}
        />
      )}
      {panelOpen && <CommunityPanel onClose={() => setPanelOpen(false)} onImport={importCommunity} />}
      {active && (
        <ImportSkillModal key={active.id} preview={active.preview} source={active.source} onClose={() => setActive(null)} />
      )}
    </div>
  );
}
