/** Part 18 — formula-injection-safe exports and a self-contained investigation report. */

import { downloadText, safeCsvCell, safeFilename } from "@/lib/siem/export";
import { CUSTODY_CAVEAT, FORENSIC_CAVEAT } from "./types";
import type {
  CustodyEntry,
  EvidenceRecord,
  ForensicCase,
  TimelineEvent,
} from "./types";

function csvDocument(rows: Array<Array<unknown>>): string {
  return `\ufeff${rows.map((row) => row.map(safeCsvCell).join(",")).join("\r\n")}`;
}

export function casesToCsv(cases: ForensicCase[], evidence: EvidenceRecord[]): string {
  const rows: Array<Array<unknown>> = [[
    "case_id", "title", "investigation_type", "priority", "status", "examiner",
    "created_at", "updated_at", "evidence_count", "description", "notes", "simulated",
  ]];
  for (const record of cases) {
    rows.push([
      record.caseId, record.title, record.investigationType, record.priority, record.status,
      record.examiner, record.createdAt, record.updatedAt,
      evidence.filter((item) => item.caseId === record.id).length,
      record.description, record.notes, record.simulated ? "SIMULATED" : "",
    ]);
  }
  return csvDocument(rows);
}

export function evidenceToCsv(records: EvidenceRecord[]): string {
  const rows: Array<Array<unknown>> = [[
    "evidence_id", "case_id", "name", "evidence_type", "original_filename", "file_size",
    "file_format", "mime_type", "sha256", "acquired_at", "source", "verification",
    "verification_detail", "notes", "simulated",
  ]];
  for (const item of records) {
    rows.push([
      item.evidenceId, item.caseId, item.name, item.evidenceType, item.originalFileName,
      item.fileSize ?? "", item.fileFormat, item.mimeType, item.sha256, item.acquiredAt,
      item.source, item.verification, item.verificationDetail, item.notes,
      item.simulated ? "SIMULATED" : "",
    ]);
  }
  return csvDocument(rows);
}

export function custodyToCsv(entries: CustodyEntry[]): string {
  const rows: Array<Array<unknown>> = [[
    "evidence_id", "sequence", "action", "occurred_at", "received_by", "previous_custodian",
    "new_custodian", "notes", "previous_hash", "record_hash", "simulated",
  ]];
  for (const entry of entries) {
    rows.push([
      entry.evidenceId, entry.sequence, entry.action, entry.occurredAt, entry.receivedBy,
      entry.previousCustodian, entry.newCustodian, entry.notes, entry.previousHash,
      entry.recordHash, entry.simulated ? "SIMULATED" : "",
    ]);
  }
  return csvDocument(rows);
}

export function timelineToCsv(events: TimelineEvent[]): string {
  const rows: Array<Array<unknown>> = [[
    "timestamp_utc", "raw_timestamp", "category", "title", "detail", "source",
    "source_reference", "timezone", "uncertainty", "case_id", "simulated",
  ]];
  for (const item of events) {
    rows.push([
      item.timestamp ?? "", item.rawTimestamp, item.category, item.title, item.detail,
      item.source, item.sourceReference, item.timezone, item.uncertainty, item.caseId,
      item.simulated ? "SIMULATED" : "",
    ]);
  }
  return csvDocument(rows);
}

export function forensicBundleToJson(input: {
  cases: ForensicCase[];
  evidence: EvidenceRecord[];
  custody: CustodyEntry[];
  timeline: TimelineEvent[];
}): string {
  return JSON.stringify({
    generatedAt: new Date().toISOString(),
    note: "Browser-local forensic lab export. No file bytes are included. Hashes are locally calculated values only.",
    caveat: FORENSIC_CAVEAT,
    custodyCaveat: CUSTODY_CAVEAT,
    caseCount: input.cases.length,
    evidenceCount: input.evidence.length,
    custodyCount: input.custody.length,
    timelineCount: input.timeline.length,
    cases: input.cases,
    evidence: input.evidence,
    custody: input.custody,
    timeline: input.timeline,
  }, null, 2);
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlRows(headers: string[], rows: Array<Array<unknown>>, max = 40): string {
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  const body = rows.slice(0, max)
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${headers.length}">No records</td></tr>`}</tbody></table>`;
}

export interface InvestigationReportInput {
  forensicCase: ForensicCase | null;
  evidence: EvidenceRecord[];
  custody: CustodyEntry[];
  timeline: TimelineEvent[];
  observations: string[];
  notes: string;
}

export function buildInvestigationReport(input: InvestigationReportInput): string {
  const record = input.forensicCase;
  const summary = [
    ["Case", record?.caseId ?? "No case selected"],
    ["Title", record?.title ?? "—"],
    ["Status", record?.status ?? "—"],
    ["Examiner", record?.examiner || "—"],
    ["Evidence items", input.evidence.length],
    ["Timeline events", input.timeline.length],
    ["Custody entries", input.custody.length],
    ["Generated", new Date().toISOString()],
  ];
  const evidenceRows = input.evidence.map((item) => [
    item.evidenceId,
    item.name,
    item.originalFileName,
    item.evidenceType,
    `${item.fileSize ?? "—"} B`,
    item.sha256,
    item.verification,
    item.acquiredAt,
    item.simulated ? "SIMULATED" : "",
  ]);
  const timelineRows = input.timeline.map((item) => [
    item.timestamp ?? "Unplaced",
    item.category,
    item.title,
    item.source,
    item.sourceReference,
    item.timezone,
    item.uncertainty,
  ]);
  const custodyRows = input.custody.map((item) => [
    item.evidenceId, item.sequence, item.action, item.occurredAt,
    item.previousCustodian, item.newCustodian, item.recordHash.slice(0, 16),
  ]);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Forensic Investigation Report — ${escapeHtml(record?.caseId ?? "no-case")}</title>
<style>
  :root { color-scheme: light; }
  body { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #111; margin: 0; padding: 28px; background: #fff; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 13px; margin: 24px 0 8px; border-bottom: 1px solid #bbb; padding-bottom: 4px; }
  p.note { color: #555; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; table-layout: fixed; }
  th, td { border: 1px solid #bbb; padding: 5px 7px; text-align: left; vertical-align: top; word-break: break-word; }
  th { background: #eee; }
  tr:nth-child(even) td { background: #fafafa; }
  .summary div { border: 1px solid #bbb; padding: 8px 12px; margin-bottom: 6px; }
  .summary strong { display: block; font-size: 13px; }
  .caveat { border: 1px solid #b58900; background: #fff8e1; padding: 10px 12px; }
  button { margin-bottom: 16px; padding: 8px 12px; font: inherit; cursor: pointer; }
  @media print { button { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<button type="button" onclick="window.print()">Print report</button>
<h1>Digital Forensics Investigation Report</h1>
<p class="note">Locally generated from browser records. No third-party enrichment is performed by this report.</p>
<div class="caveat"><strong>Scope and limitations.</strong> ${escapeHtml(FORENSIC_CAVEAT)}</div>
<div class="caveat"><strong>Custody notice.</strong> ${escapeHtml(CUSTODY_CAVEAT)}</div>
<h2>Case summary</h2>
<div class="summary">${summary.map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}</div>
<h2>Description</h2>
<p>${escapeHtml(record?.description || "No description recorded.")}</p>
<h2>Investigation notes</h2>
<p>${escapeHtml(input.notes || record?.notes || "No notes recorded.")}</p>
<h2>Evidence inventory</h2>
${htmlRows(["ID", "Name", "Original file", "Type", "Size", "SHA-256", "Verification", "Acquired", "Label"], evidenceRows, 100)}
<h2>Reconstructed timeline</h2>
${htmlRows(["UTC", "Category", "Event", "Source", "Reference", "Timezone", "Uncertainty"], timelineRows, 200)}
<h2>Chain of custody</h2>
${htmlRows(["Evidence", "Seq", "Action", "Occurred", "Previous", "New", "Record hash"], custodyRows, 200)}
<h2>Analyst observations</h2>
${htmlRows(["Observation"], input.observations.map((item) => [item]), 100)}
</body>
</html>`;
}

export function openPrintableReport(filename: string, html: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) downloadText(`${filename}.html`, html, "text/html");
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadCsv(filename: string, content: string): void {
  downloadText(`${safeFilename(filename)}.csv`, content, "text/csv");
}

export function downloadJson(filename: string, content: string): void {
  downloadText(`${safeFilename(filename)}.json`, content, "application/json");
}
