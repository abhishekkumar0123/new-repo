import { MAPPING_CAVEAT } from "./frameworks";
import type { AnalyzedFinding, CloudState } from "./types";
import { formatDisplayDate } from "./stats";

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
      .slice(0, 60) || "cloud-security-report"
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

export function findingsCsv(findings: AnalyzedFinding[]) {
  return toCsv([
    [
      "Finding ID",
      "Rule ID",
      "Title",
      "Resource",
      "Provider",
      "Category",
      "Severity",
      "Status",
      "Owner",
      "Evidence",
      "Explanation",
      "Remediation",
      "References",
      "Indicative mappings",
      "Source path",
      "Detected at",
      "Notes",
    ],
    ...findings.map((finding) => [
      finding.id,
      finding.ruleId,
      finding.title,
      finding.resource,
      finding.provider,
      finding.category,
      finding.severity,
      finding.status,
      finding.owner,
      finding.evidence,
      finding.explanation,
      finding.remediation,
      finding.references.map((item) => `${item.label}: ${item.url}`).join(" | "),
      finding.mappings
        .map((item) => `${item.framework}: ${item.reference}`)
        .join(" | "),
      finding.source,
      finding.detectedAt,
      finding.notes,
    ]),
  ]);
}

export function cloudReportText(state: CloudState) {
  const lines: string[] = [
    "OFFLINE CLOUD CONFIGURATION REVIEW",
    `Generated: ${new Date().toISOString()}`,
    "",
    "This report summarizes a local, offline review of user-supplied configuration JSON.",
    "It is not a live cloud scan, an audit, a compliance certification, or an attestation.",
    "No credentials, raw uploaded documents, or cloud API results are included.",
    "",
    `Analysis runs: ${state.runs.length}`,
    `Findings: ${state.findings.length}`,
    `Critical: ${state.findings.filter((item) => item.severity === "Critical").length}`,
    `High: ${state.findings.filter((item) => item.severity === "High").length}`,
    `Open: ${state.findings.filter((item) => item.status === "Open").length}`,
    "",
    "RECENT RUNS",
  ];

  if (state.runs.length === 0) {
    lines.push("No analysis runs recorded.");
  } else {
    state.runs.slice(0, 20).forEach((run) => {
      lines.push(
        `- ${run.label}: ${run.resourceCount} resources, ${run.findingCount} findings (${run.criticalCount} critical, ${run.highCount} high) at ${formatDisplayDate(run.createdAt)}`,
      );
    });
  }

  lines.push("", "FINDINGS");
  if (state.findings.length === 0) {
    lines.push("No findings recorded.");
  } else {
    state.findings.forEach((finding, index) => {
      lines.push(
        "",
        `${index + 1}. [${finding.severity}] ${finding.title}`,
        `Rule: ${finding.ruleId}`,
        `Resource: ${finding.resource} (${finding.provider})`,
        `Category: ${finding.category} | Status: ${finding.status} | Owner: ${finding.owner || "unassigned"}`,
        "Evidence:",
        finding.evidence,
        "Explanation:",
        finding.explanation,
        "Remediation:",
        finding.remediation,
        "References:",
        ...finding.references.map((item) => `- ${item.label}: ${item.url}`),
        "Indicative mappings:",
        ...finding.mappings.map((item) => `- ${item.framework}: ${item.reference} (${item.note})`),
        finding.notes ? `Reviewer notes: ${finding.notes}` : "",
      );
    });
  }

  lines.push("", "FRAMEWORK CAVEAT", MAPPING_CAVEAT);
  return lines.filter((line, index) => line !== "" || lines[index - 1] !== "").join("\n");
}
