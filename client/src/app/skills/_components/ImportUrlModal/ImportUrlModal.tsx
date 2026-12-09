/* ImportUrlModal — "Import from URL": the user pastes a link, the server
   downloads and parses it (nothing is stored), and the parsed fields go on to
   the same review modal as a file import. Errors stay in the form so the link
   can be fixed in place. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { SkillImportPreview } from "@devdigest/shared";
import { usePreviewSkillUrlImport } from "@/lib/hooks/skills";
import { importReasonOf } from "../../helpers";
import { SkillField } from "../SkillField";
import { s } from "./styles";

const FORM_ID = "import-url-form";

export function ImportUrlModal({
  onClose,
  onPreview,
}: {
  onClose: () => void;
  onPreview: (preview: SkillImportPreview) => void;
}) {
  const t = useTranslations("skills");
  const previewUrl = usePreviewSkillUrlImport();
  const [url, setUrl] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed || previewUrl.isPending) return;
    setError(null);
    previewUrl.mutate(
      { url: trimmed },
      {
        onSuccess: onPreview,
        onError: (err) => {
          const reason = importReasonOf(err);
          setError(reason ? t(`importErrors.${reason}`) : t("importUrl.failed"));
        },
      },
    );
  };

  return (
    <Modal
      width={560}
      title={t("importUrl.title")}
      subtitle={t("importUrl.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="secondary" size="sm" onClick={onClose} disabled={previewUrl.isPending}>
            {t("importUrl.cancel")}
          </Button>
          <Button
            kind="primary"
            size="sm"
            type="submit"
            form={FORM_ID}
            disabled={url.trim().length === 0 || previewUrl.isPending}
            loading={previewUrl.isPending}
          >
            {t("importUrl.submit")}
          </Button>
        </div>
      }
    >
      <form id={FORM_ID} style={s.form} onSubmit={submit} noValidate>
        <SkillField id="import-url" label={t("importUrl.label")} required hint={t("importUrl.hint")} error={error ?? undefined}>
          <input
            id="import-url"
            type="url"
            inputMode="url"
            autoFocus
            aria-describedby="import-url-message"
            aria-invalid={error ? true : undefined}
            className="mono"
            style={s.input}
            value={url}
            maxLength={2048}
            placeholder={t("importUrl.placeholder")}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
          />
        </SkillField>
      </form>
    </Modal>
  );
}
