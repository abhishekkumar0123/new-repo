/** Part 18 — explicitly simulated case, evidence, custody records, and timeline. */

import { SAMPLE_ARTIFACTS } from "./artifacts";
import { createCustodyEntry } from "./custody";
import { sha256Text } from "./hash";
import type {
  CaseObservation,
  CustodyEntry,
  EvidenceRecord,
  FileAnalysis,
  ForensicCase,
  ForensicState,
} from "./types";

export const SAMPLE_CASE_LABEL = "SIMULATED FORENSIC CASE";
export const SAMPLE_CASE_NOTE =
  "All case identifiers, people, hosts, timestamps, files, and hashes below are fictional lab data. " +
  "No real evidence was collected and no conclusion of authenticity or legal admissibility is implied.";

export interface SampleFile {
  name: string;
  mime: string;
  content: string;
  note: string;
}

const SHIFT_NOTE = [
  "SIMULATED LAB NOTE — NOT REAL EVIDENCE",
  "Case: CASE-20261126-SIM001",
  "Observer: A. Reviewer (fictional)",
  "2026-11-26T08:05:00Z — Workstation WKS-LAB-01 was left unlocked in the lab.",
  "2026-11-26T08:31:00Z — Reviewer observed an unfamiliar browser tab and exported history for training.",
  "No production system, real account, or third-party service is associated with this note.",
  "",
].join("\n");

export const SAMPLE_FILES: SampleFile[] = [
  {
    name: "simulated-shift-note.txt",
    mime: "text/plain",
    content: SHIFT_NOTE,
    note: "Fictional observer note with two timeline observations.",
  },
  {
    name: "simulated-auth.log",
    mime: "text/plain",
    content: SAMPLE_ARTIFACTS.find((item) => item.kind === "linux-auth")?.content ?? "",
    note: "Fictional syslog export with one successful and one failed authentication event.",
  },
  {
    name: "simulated-browser-history.json",
    mime: "application/json",
    content: SAMPLE_ARTIFACTS.find((item) => item.kind === "browser-history")?.content ?? "[]",
    note: "Fictional browser-history export, including an unsafe-looking title used to verify CSV escaping.",
  },
];

function sampleAnalysis(name: string, mime: string, sha256: string, size: number): FileAnalysis {
  return {
    fileName: name,
    extension: name.split(".").pop()?.toLowerCase() ?? "",
    mimeType: mime,
    mimeSource: "browser",
    size,
    filesystemModifiedAt: "2026-11-26T08:45:00.000Z",
    sha256,
    signatures: [],
    integrityNotes: [
      "SIMULATED: metadata is fictional and was created for workflow practice.",
      "Filesystem timestamps from a File API upload can differ from these values.",
    ],
    warnings: ["No strong binary signature is expected for this simulated text export."],
  };
}

export async function buildSampleForensicState(): Promise<ForensicState> {
  const caseRecord: ForensicCase = {
    id: "sample-case-001",
    caseId: "CASE-20261126-SIM001",
    title: "SIMULATED — Unauthorized lab workstation access",
    description:
      "Fictional training case: determine whether a lab workstation was accessed without authorization " +
      "using a shift note, a syslog export, and a browser-history export.",
    investigationType: "Incident Response",
    priority: "Medium",
    status: "Active",
    examiner: "A. Reviewer (fictional)",
    createdAt: "2026-11-26T09:00:00.000Z",
    updatedAt: "2026-11-26T09:45:00.000Z",
    notes:
      "Training workflow only. Correlate acquisition times, filesystem timestamps, embedded timestamps, " +
      "and analyst observations without treating any single source as definitive.",
    simulated: true,
  };

  const evidenceRecords: EvidenceRecord[] = [];
  const acquisitionTimes = [
    "2026-11-26T08:40:00.000Z",
    "2026-11-26T08:42:00.000Z",
    "2026-11-26T08:44:00.000Z",
  ];
  const evidenceTypes = ["File", "Log Export", "Browser Artifact"] as const;
  for (let index = 0; index < SAMPLE_FILES.length; index += 1) {
    const file = SAMPLE_FILES[index];
    const bytes = new TextEncoder().encode(file.content);
    const sha256 = await sha256Text(file.content);
    const evidenceId = `sample-evidence-00${index + 1}`;
    evidenceRecords.push({
      id: evidenceId,
      caseId: caseRecord.id,
      evidenceId: `EVD-20261126-SIM0${index + 1}`,
      name: file.note,
      evidenceType: evidenceTypes[index],
      originalFileName: file.name,
      fileSize: bytes.byteLength,
      fileFormat: file.name.split(".").pop()?.toUpperCase() ?? "TEXT",
      mimeType: file.mime,
      sha256,
      acquiredAt: acquisitionTimes[index],
      source: "SIMULATED lab workstation WKS-LAB-01",
      notes: "Simulated evidence. Hash is the SHA-256 of the fictional text content shown in the download.",
      verification: "computed_locally",
      verificationDetail: "Simulated hash computed from the bundled fictional file content. Not an independent comparison.",
      analysis: sampleAnalysis(file.name, file.mime, sha256, bytes.byteLength),
      simulated: true,
      createdAt: "2026-11-26T09:00:00.000Z",
    });
  }

  const observations: CaseObservation[] = [
    {
      id: "sample-observation-001",
      caseId: caseRecord.id,
      occurredAt: "2026-11-26T08:05:00.000Z",
      author: "A. Reviewer (fictional)",
      note: "SIMULATED: workstation observed unlocked; no photograph or independent witness exists in this case.",
      sourceReference: "simulated-shift-note.txt:4",
      createdAt: "2026-11-26T09:05:00.000Z",
      simulated: true,
    },
    {
      id: "sample-observation-002",
      caseId: caseRecord.id,
      occurredAt: "2026-11-26T08:31:00.000Z",
      author: "A. Reviewer (fictional)",
      note: "SIMULATED: reviewer exported browser history for instructional comparison with the auth log.",
      sourceReference: "simulated-shift-note.txt:5",
      createdAt: "2026-11-26T09:06:00.000Z",
      simulated: true,
    },
  ];

  const custody: CustodyEntry[] = [];
  for (const evidence of evidenceRecords) {
    const received = await createCustodyEntry(
      {
        caseId: caseRecord.id,
        evidenceId: evidence.id,
        action: "Received",
        receivedBy: "A. Reviewer (fictional)",
        previousCustodian: "Lab instructor (fictional)",
        newCustodian: "A. Reviewer (fictional)",
        occurredAt: evidence.acquiredAt,
        notes: "SIMULATED: fictional handoff used to demonstrate chronological custody entries.",
        simulated: true,
      },
      { id: `sample-custody-${evidence.id}-received`, createdAt: "2026-11-26T09:10:00.000Z" },
    );
    const analyzed = await createCustodyEntry(
      {
        caseId: caseRecord.id,
        evidenceId: evidence.id,
        action: "Analyzed",
        receivedBy: "A. Reviewer (fictional)",
        previousCustodian: "A. Reviewer (fictional)",
        newCustodian: "Forensics training bench (fictional)",
        occurredAt: "2026-11-26T09:20:00.000Z",
        notes: "SIMULATED: local metadata inspection only; no forensic imaging was performed.",
        simulated: true,
      },
      { id: `sample-custody-${evidence.id}-analyzed`, createdAt: "2026-11-26T09:21:00.000Z", previous: received },
    );
    custody.push(received, analyzed);
  }

  return {
    cases: [caseRecord],
    observations,
    evidence: evidenceRecords,
    custody,
  };
}

export function downloadSampleFile(file: SampleFile): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([file.content], { type: `${file.mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
