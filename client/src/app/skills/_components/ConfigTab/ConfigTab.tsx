/* ConfigTab — the skill form (Config tab, and /skills/new when `skill` is
   undefined). Enabled saves at once through the parent; the rest is saved
   with Save. A changed body creates a new version, so it asks for a note.
   Shared by SkillDetail (edit) and NewSkillView (create). */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, Toggle } from "@devdigest/ui";
import type { SkillDetail } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { estimateTokens } from "@/lib/estimate-tokens";
import { useCreateSkill, useDeleteSkill, useUpdateSkill } from "@/lib/hooks/skills";
import { useToast } from "@/lib/toast";
import { SkillField } from "../SkillField";
import { useUnsavedChangesGuard } from "../SkillsLabContext";
import { SKILL_LIMITS, SKILL_TYPE_OPTIONS } from "../../constants";
import { isValidSkillForm } from "../../helpers";
import { bodyLines, changedPatch, formOf, isDirty, type FormValues } from "./helpers";
import { s } from "./styles";

export function ConfigTab({
  skill,
  enabled,
  onToggleEnabled,
}: {
  /** Undefined = create a new skill. */
  skill?: SkillDetail;
  enabled?: boolean;
  onToggleEnabled?: (enabled: boolean) => void;
}) {
  const t = useTranslations("skills");
  const router = useRouter();
  const toast = useToast();
  const create = useCreateSkill();
  const update = useUpdateSkill();
  const del = useDeleteSkill();

  const [initial, setInitial] = React.useState<FormValues>(() => formOf(skill));
  const [values, setValues] = React.useState<FormValues>(initial);
  const [note, setNote] = React.useState("");
  const [nameError, setNameError] = React.useState(false);
  const highlightRef = React.useRef<HTMLPreElement>(null);

  const dirty = isDirty(initial, values);
  const bodyChanged = !!skill && values.body !== initial.body;
  const pending = create.isPending || update.isPending || del.isPending;

  useUnsavedChangesGuard(dirty);

  const set = (k: keyof FormValues) => (v: string) => {
    if (k === "name") setNameError(false);
    setValues((cur) => ({ ...cur, [k]: v }));
  };

  const onError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 409) setNameError(true);
    else toast.error(err instanceof ApiError ? err.message : t("config.saveFailed"));
  };

  const save = () => {
    if (!skill) {
      create.mutate(
        { ...values, enabled: true },
        {
          onSuccess: (created) => {
            toast.success(t("config.created", { name: created.name }));
            setInitial(values); // not dirty any more: no leave prompt
            router.push(`/skills/${created.id}?tab=config`);
          },
          onError,
        },
      );
      return;
    }
    update.mutate(
      { id: skill.id, patch: changedPatch(initial, values, note) },
      {
        onSuccess: (saved) => {
          toast.success(t("config.saved", { name: saved.name }));
          setInitial(values);
          setNote("");
        },
        onError,
      },
    );
  };

  const discard = () => {
    setValues(initial);
    setNote("");
    setNameError(false);
  };

  const remove = () => {
    if (!skill) return;
    if (!window.confirm(t("config.deleteConfirm", { name: skill.name, count: skill.agents.length }))) return;
    del.mutate(skill.id, {
      onSuccess: () => {
        toast.success(t("config.deleted", { name: skill.name }));
        router.replace("/skills");
      },
      onError,
    });
  };

  const lineCount = Math.max(values.body.split("\n").length, 12);
  const tokens = estimateTokens(values.body);

  return (
    <div style={s.wrap}>
      <div style={s.titleRow}>
        <h3 style={s.title}>{skill ? t("config.title") : t("detail.newTitle")}</h3>
        {skill && <Badge mono icon="GitCommit">{`v${skill.version}`}</Badge>}
        {skill && onToggleEnabled && (
          <label style={s.enabled}>
            <span>{t("config.enabled")}</span>
            <Toggle on={!!enabled} onChange={onToggleEnabled} />
          </label>
        )}
      </div>

      <SkillField
        id="skill-name"
        label={t("config.name")}
        required
        hint={t("config.nameHint")}
        error={nameError ? t("config.nameTaken") : undefined}
      >
        <input
          id="skill-name"
          aria-describedby="skill-name-message"
          className="mono"
          style={s.input}
          value={values.name}
          maxLength={SKILL_LIMITS.nameMax}
          placeholder={t("config.namePlaceholder")}
          onChange={(e) => set("name")(e.target.value)}
          aria-invalid={nameError || undefined}
        />
      </SkillField>

      <SkillField id="skill-description" label={t("config.description")}>
        <input
          id="skill-description"
          style={s.input}
          value={values.description}
          maxLength={SKILL_LIMITS.descriptionMax}
          placeholder={t("config.descriptionPlaceholder")}
          onChange={(e) => set("description")(e.target.value)}
        />
      </SkillField>

      <SkillField id="skill-type" label={t("config.type")}>
        <select
          id="skill-type"
          className="mono"
          style={s.input}
          value={values.type}
          onChange={(e) => set("type")(e.target.value)}
        >
          {SKILL_TYPE_OPTIONS.map((o) => (
            <option key={o} value={o}>
              {t(`type.${o}`)}
            </option>
          ))}
        </select>
      </SkillField>

      <SkillField id="skill-body" label={t("config.body")} required>
        <div style={s.editor}>
          <div style={s.editorHead}>
            <Icon.FileText size={13} />
            <span className="mono">{`${values.name || t("config.fileFallback")}.md`}</span>
            {dirty && (
              <span style={s.unsaved}>{t("config.unsaved")}</span>
            )}
            <span
              className="mono"
              style={values.body.length > SKILL_LIMITS.bodyMax ? { ...s.tokens, ...s.over } : s.tokens}
            >
              {t("config.tokens", { count: tokens })}
            </span>
          </div>
          <div style={s.editorBody}>
            <pre aria-hidden className="mono" style={s.gutter}>
              {Array.from({ length: lineCount }, (_, i) => i + 1).join("\n")}
            </pre>
            {/* The textarea's own text is transparent; the highlighted copy
                underneath shows through, so headings can have a color. */}
            <div style={s.code}>
              <pre ref={highlightRef} aria-hidden className="mono" style={s.highlight}>
                {bodyLines(values.body).map((line, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && "\n"}
                    {line.heading ? (
                      <span data-md-heading style={s.heading}>
                        {line.text}
                      </span>
                    ) : (
                      line.text
                    )}
                  </React.Fragment>
                ))}
              </pre>
              <textarea
                id="skill-body"
                className="mono"
                spellCheck={false}
                style={s.textarea}
                rows={lineCount}
                value={values.body}
                onChange={(e) => set("body")(e.target.value)}
                onScroll={(e) => {
                  if (highlightRef.current) highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }}
              />
            </div>
          </div>
        </div>
      </SkillField>

      <div style={s.actions}>
        {bodyChanged && (
          <label htmlFor="skill-note" style={s.noteLabel}>
            {t("config.changeNote")}
          </label>
        )}
        {bodyChanged && (
          <input
            id="skill-note"
            style={s.noteInput}
            value={note}
            maxLength={SKILL_LIMITS.noteMax}
            placeholder={t("config.changeNotePlaceholder")}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
        <div style={s.buttons}>
          {skill && (
            <Button kind="danger" size="sm" icon="Trash" onClick={remove} disabled={pending}>
              {t("config.delete")}
            </Button>
          )}
          <Button kind="secondary" size="sm" onClick={discard} disabled={!dirty || pending}>
            {t("config.discard")}
          </Button>
          <Button kind="primary" size="sm" onClick={save} disabled={!dirty || !isValidSkillForm(values) || pending} loading={pending}>
            {skill ? t("config.save") : t("config.create")}
          </Button>
        </div>
      </div>
    </div>
  );
}
