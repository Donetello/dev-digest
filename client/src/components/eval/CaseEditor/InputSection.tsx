/* InputSection — the case input: Diff (edit / preview), Files and PR meta tabs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Tabs } from "@devdigest/ui";
import { DiffPreview } from "../DiffPreview/DiffPreview";
import { diffFileStats, parseCaseDiff, type CaseDiffFile } from "../DiffPreview/helpers";
import { errorStyle, fieldStyle, labelStyle, monoArea } from "./constants";
import type { ParsedExpectedOutput } from "./helpers";
import type { CaseFormValues, Tab, View } from "./types";

export function InputSection({
  titleId,
  values,
  parsed,
  diffError,
  diffRef,
  nav,
  onChange,
}: {
  titleId: string;
  values: CaseFormValues;
  parsed: ParsedExpectedOutput;
  diffError: string | undefined;
  diffRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Which tab and which Diff view are shown, and how to change them. */
  nav: { tab: Tab; view: View; onTab: (tab: Tab) => void; onView: (view: View) => void };
  onChange: <K extends keyof CaseFormValues>(key: K, value: CaseFormValues[K]) => void;
}) {
  const t = useTranslations("eval");
  const { tab, view, onTab, onView } = nav;
  const files = React.useMemo(() => parseCaseDiff(values.diff), [values.diff]);
  const tabs = [
    { key: "diff", label: t("caseEditor.tabs.diff") },
    { key: "files", label: t("caseEditor.tabs.files"), count: files.length },
    { key: "prMeta", label: t("caseEditor.tabs.prMeta") },
  ];
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={labelStyle}>{t("caseEditor.inputLabel")}</span>
        <div style={{ flex: 1 }}>
          <Tabs tabs={tabs} value={tab} onChange={(k) => onTab(k as Tab)} pad="0" />
        </div>
        {tab === "diff" && (
          <div role="group" aria-label={t("caseEditor.view.label")} style={{ display: "inline-flex", gap: 4 }}>
            {(["edit", "preview"] as const).map((v) => (
              <Button key={v} kind="tertiary" size="sm" active={view === v} aria-pressed={view === v} onClick={() => onView(v)}>
                {t(`caseEditor.view.${v}`)}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div style={{ marginTop: 12 }}>
        {tab === "diff" && (
          <DiffTab
            titleId={titleId}
            diff={values.diff}
            view={view}
            parsed={parsed}
            error={diffError}
            diffRef={diffRef}
            onChange={(v) => onChange("diff", v)}
          />
        )}
        {tab === "files" && <FilesTab files={files} />}
        {tab === "prMeta" && (
          <PrMetaTab
            titleId={titleId}
            title={values.prTitle}
            body={values.prBody}
            onTitle={(v) => onChange("prTitle", v)}
            onBody={(v) => onChange("prBody", v)}
          />
        )}
      </div>
    </div>
  );
}

function DiffTab({
  titleId,
  diff,
  view,
  parsed,
  error,
  diffRef,
  onChange,
}: {
  titleId: string;
  diff: string;
  view: View;
  parsed: ParsedExpectedOutput;
  error: string | undefined;
  diffRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("eval");
  const errorId = `${titleId}-diff-error`;
  return (
    <>
      {view === "edit" ? (
        <textarea
          ref={diffRef}
          className="mono"
          aria-label={t("caseEditor.diffLabel")}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          rows={12}
          value={diff}
          placeholder={t("caseEditor.diffPlaceholder")}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          style={monoArea}
        />
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          <DiffPreview diff={diff} expectations={parsed.ok ? parsed.items : []} />
          {!parsed.ok && <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("caseEditor.previewInvalid")}</div>}
        </div>
      )}
      {error && (
        <div id={errorId} role="alert" style={errorStyle}>
          {error}
        </div>
      )}
    </>
  );
}

function FilesTab({ files }: { files: CaseDiffFile[] }) {
  const t = useTranslations("eval");
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
      {files.length === 0 && <li style={{ color: "var(--text-secondary)" }}>{t("common.diffPreview.empty")}</li>}
      {diffFileStats(files).map((f, i) => (
        <li key={`${f.path}:${i}`} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <span className="mono">{f.path}</span>
          <span className="tnum" style={{ color: "var(--text-primary)" }}>
            {t("caseEditor.filesCounts", { added: f.added, removed: f.removed })}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PrMetaTab({
  titleId,
  title,
  body,
  onTitle,
  onBody,
}: {
  titleId: string;
  title: string;
  body: string;
  onTitle: (value: string) => void;
  onBody: (value: string) => void;
}) {
  const t = useTranslations("eval");
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div>
        <label htmlFor={`${titleId}-pr-title`} style={labelStyle}>
          {t("caseEditor.titleLabel")}
        </label>
        <input
          id={`${titleId}-pr-title`}
          value={title}
          placeholder={t("caseEditor.titlePlaceholder")}
          onChange={(e) => onTitle(e.target.value)}
          style={{ ...fieldStyle, marginTop: 8 }}
        />
      </div>
      <div>
        <label htmlFor={`${titleId}-pr-body`} style={labelStyle}>
          {t("caseEditor.bodyLabel")}
        </label>
        <textarea
          id={`${titleId}-pr-body`}
          rows={5}
          value={body}
          placeholder={t("caseEditor.bodyPlaceholder")}
          onChange={(e) => onBody(e.target.value)}
          style={{ ...fieldStyle, marginTop: 8, resize: "vertical" }}
        />
      </div>
    </div>
  );
}
