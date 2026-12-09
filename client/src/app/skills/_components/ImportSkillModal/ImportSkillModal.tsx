/* ImportSkillModal — the preview after a file or URL is parsed or a community
   skill is picked. The user reviews/edits name, description and type, reads the body and
   the trust banner, then saves: the skill is stored disabled ("needs vetting").
   The body is not editable here; one over the limit must be shortened at the source. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Icon, Markdown, Modal } from "@devdigest/ui";
import type { SkillImportPreview, SkillType } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { estimateTokens } from "@/lib/estimate-tokens";
import { useCreateSkill, useSkills } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { SKILL_LIMITS, SKILL_NAME_PATTERN, SKILL_TYPE_OPTIONS } from "../../constants";
import { freeSkillName, isValidSkillForm } from "../../helpers";
import { SkillField } from "../SkillField";
import { s } from "./styles";

export function ImportSkillModal({
  preview,
  source,
  onClose,
}: {
  preview: SkillImportPreview;
  source: "imported_file" | "imported_url" | "community";
  onClose: () => void;
}) {
  const t = useTranslations("skills");
  const router = useRouter();
  const toast = useToast();
  const create = useCreateSkill();
  const skills = useSkills();

  const [name, setName] = React.useState(preview.name);
  const [description, setDescription] = React.useState(preview.description);
  const [type, setType] = React.useState<SkillType>(preview.type);
  const [serverTaken, setServerTaken] = React.useState(false);

  const takenNames = React.useMemo(
    () => new Set((skills.data ?? []).map((sk) => sk.name.toLowerCase())),
    [skills.data],
  );
  const suggestion = freeSkillName(name.toLowerCase(), takenNames);
  const taken = serverTaken || takenNames.has(name.toLowerCase());

  const nameValid = SKILL_NAME_PATTERN.test(name) && name.length <= SKILL_LIMITS.nameMax;

  const body = preview.body;
  const bodyTooLong = body.length > SKILL_LIMITS.bodyMax;
  const canSave = isValidSkillForm({ name, description, body }) && !taken && !bodyTooLong && !create.isPending;

  const save = () => {
    create.mutate(
      { name, description, type, body, source },
      {
        onSuccess: (created) => {
          router.push(`/skills/${created.id}`);
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            setServerTaken(true);
            // The local list did not know the name; refresh it so "Use X" is computed from fresh data.
            void skills.refetch();
          } else toast.error(err instanceof ApiError ? err.message : t("importPreview.saveFailed"));
        },
      },
    );
  };

  const nameError = taken ? (
    <>
      {t("importPreview.nameTaken", { name })}
      {suggestion !== name && (
        <button
          type="button"
          style={s.useName}
          onClick={() => {
            setName(suggestion);
            setServerTaken(false);
          }}
        >
          {t("importPreview.useName", { name: suggestion })}
        </button>
      )}
    </>
  ) : nameValid ? undefined : (
    t("importPreview.nameInvalid", { max: SKILL_LIMITS.nameMax })
  );

  const descriptionError =
    description.trim().length === 0
      ? t("importPreview.descriptionMissing")
      : description.length > SKILL_LIMITS.descriptionMax
        ? t("importPreview.descriptionTooLong", { max: SKILL_LIMITS.descriptionMax })
        : undefined;

  return (
    <Modal
      width={760}
      title={t("importPreview.title")}
      subtitle={t("importPreview.subtitle")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="secondary" size="sm" onClick={onClose} disabled={create.isPending}>
            {t("importPreview.cancel")}
          </Button>
          <Button kind="primary" size="sm" onClick={save} disabled={!canSave} loading={create.isPending}>
            {t("importPreview.save")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <div role="note" style={s.banner}>
          <Icon.AlertTriangle size={16} />
          <span>{t("importPreview.trustBanner")}</span>
        </div>

        {preview.warnings.length > 0 && (
          <div style={s.section}>
            <div id="import-warnings-title" style={s.heading}>
              {t("importPreview.warningsTitle")}
            </div>
            <ul aria-labelledby="import-warnings-title" style={s.list}>
              {preview.warnings.map((w) => (
                <li key={w}>{t(`importPreview.warnings.${w}`)}</li>
              ))}
            </ul>
          </div>
        )}

        <SkillField id="import-name" label={t("config.name")} required hint={t("config.nameHint")} error={nameError}>
          <input
            id="import-name"
            aria-describedby="import-name-message"
            aria-invalid={nameError ? true : undefined}
            className="mono"
            style={s.input}
            value={name}
            maxLength={SKILL_LIMITS.nameMax}
            onChange={(e) => {
              setServerTaken(false);
              setName(e.target.value);
            }}
          />
        </SkillField>

        <SkillField
          id="import-description"
          label={t("config.description")}
          required
          error={descriptionError}
        >
          <input
            id="import-description"
            aria-describedby="import-description-message"
            aria-invalid={descriptionError ? true : undefined}
            style={s.input}
            value={description}
            maxLength={SKILL_LIMITS.descriptionMax}
            placeholder={t("config.descriptionPlaceholder")}
            onChange={(e) => setDescription(e.target.value)}
          />
        </SkillField>

        <SkillField id="import-type" label={t("config.type")}>
          <select
            id="import-type"
            className="mono"
            style={s.input}
            value={type}
            onChange={(e) => setType(e.target.value as SkillType)}
          >
            {SKILL_TYPE_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {t(`type.${o}`)}
              </option>
            ))}
          </select>
        </SkillField>

        <SkillField
          id="import-body"
          label={t("importPreview.bodyTitle")}
          error={bodyTooLong ? t("importPreview.bodyTooLong", { max: SKILL_LIMITS.bodyMax }) : undefined}
        >
          <div style={s.bodyHead}>
            <span
              className="mono"
              style={bodyTooLong ? { ...s.tokens, ...s.over } : s.tokens}
            >
              {t("config.tokens", { count: estimateTokens(body) })}
            </span>
          </div>
          <div id="import-body" role="region" aria-label={t("importPreview.bodyTitle")} tabIndex={0} className="skill-preview" style={s.preview}>
            <Markdown>{body}</Markdown>
          </div>
        </SkillField>

        {preview.ignored_files.length > 0 && (
          <div style={s.section}>
            <div id="import-ignored-title" style={s.heading}>
              {t("importPreview.ignoredTitle")}
            </div>
            <ul aria-labelledby="import-ignored-title" className="mono" style={s.list}>
              {preview.ignored_files.map((f, i) => (
                <li key={`${f}-${i}`}>{f}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
