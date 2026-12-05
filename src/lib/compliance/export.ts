import type {
  AssessmentRecord,
  ComplianceStats,
  GapItem,
  RemediationRecord,
} from "./types";
import { formatDisplayDate, formatTimestamp } from "./stats";

function csvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Reduce spreadsheet formula injection from user-authored notes.
  const safe = /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(rows: Array<Array<string | number | null | undefined>>) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function safeFilename(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "compliance-report"
  );
}

export function downloadText(filename: string, content: string, mime: string) {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function assessmentCsv(assessments: AssessmentRecord[]) {
  return toCsv([
    [
      "Assessment ID",
      "Framework",
      "Control ID",
      "Control Name",
      "Public Summary",
      "Status",
      "Evidence Notes",
      "Owner",
      "Last Reviewed",
      "Remediation Notes",
      "Updated At",
    ],
    ...assessments.map((item) => [
      item.id,
      item.frameworkId,
      item.controlId,
      item.controlName,
      item.controlSummary,
      item.status,
      item.evidenceNotes,
      item.owner,
      item.lastReviewed,
      item.remediationNotes,
      item.updatedAt,
    ]),
  ]);
}

export function remediationCsv(remediations: RemediationRecord[]) {
  return toCsv([
    [
      "Finding ID",
      "Framework",
      "Control ID",
      "Finding Title",
      "Priority",
      "Description",
      "Action",
      "Owner",
      "Due Date",
      "Status",
      "Completion Notes",
      "Updated At",
    ],
    ...remediations.map((item) => [
      item.id,
      item.frameworkId,
      item.controlId,
      item.findingTitle,
      item.priority,
      item.description,
      item.action,
      item.owner,
      item.dueDate,
      item.status,
      item.completionNotes,
      item.updatedAt,
    ]),
  ]);
}

export function gapCsv(gaps: GapItem[]) {
  return toCsv([
    [
      "Framework",
      "Control ID",
      "Control Name",
      "Category",
      "Gap Kind",
      "Status",
      "Severity",
      "Owner",
      "Evidence Notes",
      "Guidance",
      "Linked Findings",
      "Official Reference",
    ],
    ...gaps.map((gap) => [
      gap.frameworkName,
      gap.controlId,
      gap.controlName,
      gap.category,
      gap.kind,
      gap.status,
      gap.severity,
      gap.owner,
      gap.evidenceNotes,
      gap.guidance,
      gap.linkedRemediationIds.join(" "),
      gap.officialUrl ?? "",
    ]),
  ]);
}

export function reportText(
  stats: ComplianceStats,
  assessments: AssessmentRecord[],
  remediations: RemediationRecord[],
  gaps: GapItem[],
  generatedAt: string,
) {
  const lines = [
    "SECURITY COMPLIANCE & FRAMEWORK ASSESSMENT CENTER - SELF-ASSESSMENT SUMMARY",
    "",
    "Non-official report. This document is generated from records entered in this browser/session. It is not an audit, attestation, certification, or compliance statement issued by any standards body.",
    "",
    `Generated: ${formatTimestamp(generatedAt)}`,
    `Catalog controls represented: ${stats.totalCatalogControls}`,
    `Assessment records: ${stats.totalRecords}`,
    `Reviewed controls (status not 'Not Assessed'): ${stats.totalAssessed}`,
    `Progress vs. catalog: ${stats.progressPercent}%`,
    `Compliant: ${stats.compliant} | Partially Compliant: ${stats.partial} | Non-Compliant: ${stats.nonCompliant} | Not Assessed: ${stats.notAssessed} | Not Applicable: ${stats.notApplicable}`,
    `Outstanding remediation items: ${stats.outstandingRemediations} (overdue: ${stats.overdueRemediations})`,
    "",
    "FRAMEWORK STATUS",
    ...stats.byFramework.map(
      (item) =>
        `${item.frameworkName}: ${item.assessed}/${item.catalogControls} reviewed (${item.progressPercent}%), ${item.compliant} compliant, ${item.partial} partial, ${item.nonCompliant} non-compliant`,
    ),
    "",
    `ASSESSMENT RECORDS (${assessments.length})`,
    ...assessments.map(
      (item) =>
        `- [${item.frameworkId}] ${item.controlId} ${item.controlName}: ${item.status}; owner=${item.owner || "unassigned"}; reviewed=${formatDisplayDate(item.lastReviewed)}`,
    ),
    "",
    `REMEDIATION ITEMS (${remediations.length})`,
    ...remediations.map(
      (item) =>
        `- [${item.priority}] ${item.findingTitle} (${item.frameworkId} ${item.controlId}): ${item.status}; owner=${item.owner || "unassigned"}; due=${formatDisplayDate(item.dueDate)}`,
    ),
    "",
    `GAP SUMMARY (${gaps.length})`,
    ...gaps.map(
      (gap) =>
        `- [${gap.severity}/${gap.kind}] ${gap.frameworkName} ${gap.controlId} ${gap.controlName}`,
    ),
    "",
    "End of non-official self-assessment summary.",
  ];
  return lines.join("\n");
}
