/* CreateSkillModal — the accepted conventions merged into one skill draft the user can edit.
   Saved with source "extracted" and type "convention"; saving it enabled marks it as vetted
   (the user has just reviewed the body here). */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Icon, Modal, Toggle } from "@devdigest/ui";
import type { ConventionCandidate } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { estimateTokens } from "@/lib/estimate-tokens";
import { useCreateSkill, useSkills } from "@/lib/hooks/skills";
import { SKILL_LIMITS, SKILL_NAME_PATTERN, freeSkillName, isValidSkillForm } from "@/lib/skill-rules";
import { useToast } from "@/lib/toast";
import { buildSkillDraft } from "../../helpers";
import { s } from "./styles";

export function CreateSkillModal({
  repoFullName,
  accepted,
  onClose,
}: {
  repoFullName: string;
  accepted: ConventionCandidate[];
  onClose: () => void;
}) {
  const t = useTranslations("conventions.modal");
  const router = useRouter();
  const toast = useToast();
  const create = useCreateSkill();
  const skills = useSkills();

  // The draft is computed once: later edits of the cards must not overwrite the user's text.
  const [draft] = React.useState(() => buildSkillDraft(repoFullName, accepted));
  const [name, setName] = React.useState(draft.name);
  const [description, setDescription] = React.useState(draft.description);
  const [body, setBody] = React.useState(draft.body);
  const [enabled, setEnabled] = React.useState(true);
  const [serverTaken, setServerTaken] = React.useState(false);

  const takenNames = React.useMemo(
    () => new Set((skills.data ?? []).map((sk) => sk.name.toLowerCase())),
    [skills.data],
  );
  const taken = serverTaken || takenNames.has(name.toLowerCase());
  const suggestion = freeSkillName(name.toLowerCase(), takenNames);
  const nameValid = SKILL_NAME_PATTERN.test(name) && name.length <= SKILL_LIMITS.nameMax;
  const bodyTooLong = body.length > SKILL_LIMITS.bodyMax;
  const canSave = isValidSkillForm({ name, description, body }) && !taken && !create.isPending;

  const save = () => {
    create.mutate(
      { name, description, type: "convention", body, enabled, source: "extracted" },
      {
        onSuccess: (created) => {
          router.push(`/skills/${created.id}`);
          onClose();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            setServerTaken(true);
            void skills.refetch();
          } else toast.error(err instanceof ApiError ? err.message : t("saveFailed"));
        },
      },
    );
  };

  const nameError = taken ? (
    <>
      {t("nameTaken", { name })}
      {suggestion !== name && (
        <button
          type="button"
          style={s.useName}
          onClick={() => {
            setName(suggestion);
            setServerTaken(false);
          }}
        >
          {t("useName", { name: suggestion })}
        </button>
      )}
    </>
  ) : nameValid ? undefined : (
    t("nameInvalid", { max: SKILL_LIMITS.nameMax })
  );

  const descriptionError =
    description.trim().length === 0
      ? t("descriptionMissing")
      : description.length > SKILL_LIMITS.descriptionMax
        ? t("descriptionTooLong", { max: SKILL_LIMITS.descriptionMax })
        : undefined;

  const bodyError = body.trim().length === 0
    ? t("bodyMissing")
    : bodyTooLong
      ? t("bodyTooLong", { max: SKILL_LIMITS.bodyMax })
      : undefined;

  return (
    <Modal
      width={760}
      title={t("title")}
      subtitle={t("subtitle", { count: accepted.length, repo: repoFullName })}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <span style={s.saved}>
            <Icon.GitCommit size={13} />
            {t("savedAs")}
          </span>
          <Button kind="secondary" size="sm" onClick={onClose} disabled={create.isPending}>
            {t("cancel")}
          </Button>
          <Button kind="primary" size="sm" onClick={save} disabled={!canSave} loading={create.isPending}>
            {t("create")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <div style={s.field}>
          <label htmlFor="conv-skill-name" style={s.label}>
            {t("name")}
          </label>
          <input
            id="conv-skill-name"
            className="mono"
            style={s.input}
            value={name}
            maxLength={SKILL_LIMITS.nameMax}
            aria-invalid={nameError ? true : undefined}
            aria-describedby="conv-skill-name-message"
            onChange={(e) => {
              setServerTaken(false);
              setName(e.target.value);
            }}
          />
          {nameError ? (
            <div id="conv-skill-name-message" role="alert" style={s.error}>
              {nameError}
            </div>
          ) : (
            <div id="conv-skill-name-message" style={s.hint}>
              {t("nameHint")}
            </div>
          )}
        </div>

        <div style={s.field}>
          <label htmlFor="conv-skill-description" style={s.label}>
            {t("description")}
          </label>
          <input
            id="conv-skill-description"
            style={s.input}
            value={description}
            aria-invalid={descriptionError ? true : undefined}
            aria-describedby={descriptionError ? "conv-skill-description-message" : undefined}
            onChange={(e) => setDescription(e.target.value)}
          />
          {descriptionError && (
            <div id="conv-skill-description-message" role="alert" style={s.error}>
              {descriptionError}
            </div>
          )}
        </div>

        <div style={s.row}>
          <div style={{ ...s.field, ...s.half }}>
            <label htmlFor="conv-skill-type" style={s.label}>
              {t("type")}
            </label>
            <input id="conv-skill-type" className="mono" style={s.input} value="convention" readOnly disabled />
          </div>
          <div style={{ ...s.field, ...s.half }}>
            <label style={s.label}>
              {t("enabled")}
              <span style={s.toggle}>
                <Toggle on={enabled} onChange={setEnabled} size={17} />
              </span>
            </label>
            <div style={s.hint}>{enabled ? t("enabledHint") : t("disabledHint")}</div>
          </div>
        </div>

        <div style={s.field}>
          <label htmlFor="conv-skill-body" style={s.label}>
            {t("body")}
          </label>
          <textarea
            id="conv-skill-body"
            className="mono"
            rows={14}
            style={s.textarea}
            value={body}
            aria-invalid={bodyError ? true : undefined}
            onChange={(e) => setBody(e.target.value)}
          />
          <div style={s.bodyHead}>
            {bodyError && (
              <span role="alert" style={s.error}>
                {bodyError}
              </span>
            )}
            <span className="mono" style={bodyTooLong ? { ...s.tokens, ...s.over } : s.tokens}>
              {t("tokens", { count: estimateTokens(body) })}
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
