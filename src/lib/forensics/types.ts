/** Part 18 — browser-only forensic lab domain types and bounds. */

export const MAX_EVIDENCE_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_ARTIFACT_TEXT_BYTES = 8 * 1024 * 1024;
export const MAX_ARTIFACT_RECORDS = 750;

export const INVESTIGATION_TYPES = [
  "Incident Response",
  "Malware Triage",
  "Phishing",
  "Insider Threat",
  "Fraud",
  "Compliance",
  "Other",
] as const;
export type InvestigationType = (typeof INVESTIGATION_TYPES)[number];

export const CASE_PRIORITIES = ["Critical", "High", "Medium", "Low"] as const;
export type CasePriority = (typeof CASE_PRIORITIES)[number];

export const CASE_STATUSES = ["Open", "Active", "On Hold", "Closed"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const EVIDENCE_TYPES = [
  "File",
  "Disk Image",
  "Memory Image",
  "Log Export",
  "Browser Artifact",
  "Network Capture",
  "Email",
  "Document",
  "Other",
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const CUSTODY_ACTIONS = [
  "Received",
  "Acquired",
  "Transferred",
  "Analyzed",
  "Copied",
  "Verified",
  "Stored",
  "Released",
] as const;
export type CustodyAction = (typeof CUSTODY_ACTIONS)[number];

export const TIMELINE_CATEGORIES = [
  "Filesystem",
  "Embedded Metadata",
  "Browser History",
  "Download History",
  "Cookie Metadata",
  "Authentication",
  "System Event",
  "Application Log",
  "Acquisition",
  "Custody",
  "Analyst Observation",
] as const;
export type TimelineCategory = (typeof TIMELINE_CATEGORIES)[number];

export const ARTIFACT_KINDS = [
  "auto",
  "browser-history",
  "browser-downloads",
  "cookie-metadata",
  "windows-eventlog",
  "linux-auth",
  "application-log",
  "generic-csv",
  "generic-json",
] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export const HASH_VERIFICATION_STATES = [
  "not_checked",
  "computed_locally",
  "match",
  "mismatch",
  "invalid_reference",
] as const;
export type HashVerificationState = (typeof HASH_VERIFICATION_STATES)[number];

export interface ForensicCase {
  id: string;
  caseId: string;
  title: string;
  description: string;
  investigationType: InvestigationType;
  priority: CasePriority;
  status: CaseStatus;
  examiner: string;
  createdAt: string;
  updatedAt: string;
  notes: string;
  simulated: boolean;
}

export interface CaseObservation {
  id: string;
  caseId: string;
  occurredAt: string;
  author: string;
  note: string;
  sourceReference: string;
  createdAt: string;
  simulated: boolean;
}

export interface SignatureMatch {
  label: string;
  offset: number;
  bytes: string;
}

export interface ExifFields {
  make?: string;
  model?: string;
  artist?: string;
  copyright?: string;
  dateTime?: string;
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  orientation?: string;
  exposureTime?: string;
  fNumber?: string;
  iso?: string;
  focalLength?: string;
  focalLength35mm?: string;
  software?: string;
  imageWidth?: number;
  imageHeight?: number;
  gpsLatitude?: number;
  gpsLongitude?: number;
  gpsAltitude?: number;
  gpsDate?: string;
}

export interface ImageInspection {
  format: string;
  width?: number;
  height?: number;
  exif: ExifFields;
  exifBlockPresent: boolean;
  embeddedTimestampCount: number;
  structureChecks: string[];
  limitations: string[];
}

export interface PdfMetadata {
  title?: string;
  author?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  creationDate?: string;
  modDate?: string;
  keywords?: string;
  xmpPresent: boolean;
  limitation: string;
}

export interface FileAnalysis {
  fileName: string;
  extension: string;
  mimeType: string;
  mimeSource: "browser" | "signature" | "unknown";
  size: number;
  /** Filesystem timestamp exposed by the File API, not embedded metadata. */
  filesystemModifiedAt: string | null;
  sha256: string;
  signatures: SignatureMatch[];
  image?: ImageInspection;
  pdf?: PdfMetadata;
  integrityNotes: string[];
  warnings: string[];
}

export interface EvidenceRecord {
  id: string;
  caseId: string;
  evidenceId: string;
  name: string;
  evidenceType: EvidenceType;
  originalFileName: string;
  fileSize: number | null;
  fileFormat: string;
  mimeType: string;
  sha256: string;
  acquiredAt: string;
  source: string;
  notes: string;
  verification: HashVerificationState;
  verificationDetail: string;
  /** Bounded analysis snapshot. File bytes are never persisted. */
  analysis: FileAnalysis | null;
  simulated: boolean;
  createdAt: string;
}

export interface CustodyEntry {
  id: string;
  caseId: string;
  evidenceId: string;
  action: CustodyAction;
  receivedBy: string;
  previousCustodian: string;
  newCustodian: string;
  occurredAt: string;
  notes: string;
  createdAt: string;
  sequence: number;
  previousHash: string;
  recordHash: string;
  simulated: boolean;
}

export interface ForensicState {
  cases: ForensicCase[];
  observations: CaseObservation[];
  evidence: EvidenceRecord[];
  custody: CustodyEntry[];
}

export interface ArtifactField {
  label: string;
  value: string;
}

export interface ArtifactEvent {
  id: string;
  category: TimelineCategory;
  timestamp: string | null;
  rawTimestamp: string | null;
  title: string;
  detail: string;
  sourceReference: string;
  timezone: string;
  uncertainty: string;
  fields: ArtifactField[];
}

export interface ArtifactParseResult {
  kind: Exclude<ArtifactKind, "auto">;
  sourceName: string;
  events: ArtifactEvent[];
  warnings: string[];
  unsupportedNotes: string[];
}

export interface TimelineEvent {
  id: string;
  caseId: string;
  category: TimelineCategory;
  timestamp: string | null;
  rawTimestamp: string | null;
  title: string;
  detail: string;
  source: string;
  sourceReference: string;
  timezone: string;
  uncertainty: string;
  origin: "filesystem" | "embedded" | "artifact" | "custody" | "observation";
  simulated: boolean;
}

export interface InvestigationLink {
  id: string;
  module: string;
  label: string;
  href: string;
}

export const FORENSIC_CAVEAT =
  "Browser-based inspection provides educational metadata and locally computed hashes only. " +
  "It is not disk imaging, deleted-file recovery, memory acquisition, or a full forensic suite. " +
  "A hash proves byte-for-byte comparison within the observed data, not authenticity, origin, " +
  "legal admissibility, or absence of manipulation.";

export const CUSTODY_CAVEAT =
  "The append-only view and local hash chain discourage accidental edits in this browser. " +
  "They do not create a legally admissible chain of custody or independently attest to who handled evidence.";

export const ARTIFACT_PRIVACY_CAVEAT =
  "Parse only exports you are authorized to review. This tool never accesses another device or browser. " +
  "Cookie values are redacted and no file bytes or parsed artifact content leave this browser automatically.";
