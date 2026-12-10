/** Pure helpers of the Files changed tab. */
import { SEV } from "@devdigest/ui";
import type { DiffFinding } from "@/components/diff-viewer";
import type { FindingRecord, PrFile, Severity, SmartDiffResponse } from "@devdigest/shared";
import { SEVERITY_ORDER } from "../FindingsPanel/constants";
import type { SmartDiffFileGroup } from "./_components/SmartDiffGroups";

/** Non-dismissed findings → diff markers (colour and icon from SEV, label from the caller). */
export function toDiffFindings(findings: FindingRecord[], label: (severity: Severity) => string): DiffFinding[] {
  return findings
    .filter((f) => !f.dismissed_at)
    .map((f) => ({
      id: f.id,
      path: f.file,
      startLine: f.start_line,
      endLine: f.end_line,
      rank: SEVERITY_ORDER[f.severity] ?? 9,
      color: SEV[f.severity].c,
      icon: SEV[f.severity].icon,
      label: label(f.severity),
      title: f.title,
    }));
}

/**
 * Smart-diff groups joined with `pr.files` (the patch comes from there). Order of groups and files is the
 * server's. Null when a `pr.files` path is missing in the response (stale `pr_files`): the caller falls back
 * to the original order, so no file is lost. Paths of the response that are not in `pr.files` are ignored.
 */
export function groupFiles(files: PrFile[], smart: SmartDiffResponse): SmartDiffFileGroup[] | null {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const covered = new Set<string>();
  const groups: SmartDiffFileGroup[] = [];
  for (const g of smart.groups) {
    const groupFiles: PrFile[] = [];
    let filesWithFindings = 0;
    for (const sf of g.files) {
      const file = byPath.get(sf.path);
      if (!file) continue;
      covered.add(sf.path);
      groupFiles.push(file);
      if (sf.finding_lines.length > 0) filesWithFindings++;
    }
    if (groupFiles.length > 0) groups.push({ role: g.role, files: groupFiles, filesWithFindings });
  }
  return files.every((f) => covered.has(f.path)) ? groups : null;
}
